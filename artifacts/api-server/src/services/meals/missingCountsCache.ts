import { randomUUID } from "node:crypto";
import pg from "pg";
import { logger } from "../../lib/logger";
import type { RecipeMissingCount } from "./missingIngredientsService";

/**
 * Per-user, in-process cache for `getMissingCountsForRecipeIds`. The meal
 * planner mounts this endpoint on every visit and re-runs it whenever the
 * recipe list or plan changes; without caching that means repeatedly diffing
 * the user's whole pantry against every planned recipe.
 *
 * Cache layout: `userId -> (recipeIdsHash -> { value, expiresAt })`.
 * Entries are bounded with a short TTL as defense-in-depth — the authoritative
 * invalidation happens explicitly via `invalidateMissingCountsCache(userId)`,
 * which the pantry/recipe/push-missing mutators all call.
 *
 * Cross-instance invalidation: every call to `invalidateMissingCountsCache`
 * also publishes a Postgres NOTIFY on `INVALIDATE_CHANNEL` carrying the
 * affected userId. Each API instance runs a dedicated LISTEN client (started
 * once via `startMissingCountsCacheListener`) that drops the matching local
 * entry on receipt. Notifications include the publisher's `INSTANCE_ID` so an
 * instance ignores its own echo (the local cache was already cleared
 * synchronously). Stale-window across tabs/devices in a multi-instance deploy
 * is therefore the round-trip latency to Postgres (well under one second on a
 * healthy connection) instead of the 5-minute TTL.
 */

const TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_KEYS_PER_USER = 32;

const INVALIDATE_CHANNEL = "lifeflow_missing_counts_invalidate";
const INSTANCE_ID = randomUUID();
const RECONNECT_DELAY_MS = 2_000;

interface Entry {
  value: RecipeMissingCount[];
  expiresAt: number;
}

const cache = new Map<string, Map<string, Entry>>();

export function buildRecipeIdsKey(recipeIds: string[]): string {
  return Array.from(new Set(recipeIds)).sort().join(",");
}

export function getCachedMissingCounts(
  userId: string,
  recipeIdsKey: string,
): RecipeMissingCount[] | null {
  const userCache = cache.get(userId);
  if (!userCache) return null;
  const entry = userCache.get(recipeIdsKey);
  if (!entry) return null;
  if (entry.expiresAt < Date.now()) {
    userCache.delete(recipeIdsKey);
    return null;
  }
  return entry.value;
}

export function setCachedMissingCounts(
  userId: string,
  recipeIdsKey: string,
  value: RecipeMissingCount[],
): void {
  let userCache = cache.get(userId);
  if (!userCache) {
    userCache = new Map();
    cache.set(userId, userCache);
  }
  if (userCache.size >= MAX_KEYS_PER_USER && !userCache.has(recipeIdsKey)) {
    // Evict the oldest key (insertion order) to keep memory bounded.
    const firstKey = userCache.keys().next().value;
    if (firstKey !== undefined) userCache.delete(firstKey);
  }
  userCache.set(recipeIdsKey, { value, expiresAt: Date.now() + TTL_MS });
}

/**
 * Drop the cached entries for a user on THIS instance only. Used by the
 * NOTIFY listener so a remote invalidation doesn't recursively re-publish.
 */
function invalidateLocal(userId: string): void {
  cache.delete(userId);
}

export function invalidateMissingCountsCache(userId: string): void {
  invalidateLocal(userId);
  // Fan out to other instances. Fire-and-forget: a failed publish is logged
  // but never breaks the caller — local invalidation already succeeded and
  // the TTL is the safety net.
  void publishInvalidate(userId);
}

// ─── Postgres LISTEN/NOTIFY plumbing ─────────────────────────────────────────

let listenClient: pg.Client | null = null;
let listenStarting: Promise<void> | null = null;
let reconnectTimer: NodeJS.Timeout | null = null;
let stopped = false;

function buildPayload(userId: string): string {
  return JSON.stringify({ userId, sender: INSTANCE_ID });
}

// A single dedicated, lazily-created publisher pool. Reusing connections
// avoids the connect/disconnect churn of opening a fresh client per
// invalidation under mutation spikes. Capped at a small size — pg_notify is
// cheap and we never need more than a handful of concurrent publishes.
let publisherPool: pg.Pool | null = null;

function getPublisherPool(): pg.Pool | null {
  if (!process.env.DATABASE_URL) return null;
  if (publisherPool) return publisherPool;
  publisherPool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 2,
    idleTimeoutMillis: 30_000,
  });
  publisherPool.on("error", (err) => {
    // Idle-client errors are surfaced here; the pool will replace the client
    // on next checkout, so we just log.
    logger.warn({ err }, "missingCountsCache: publisher pool error");
  });
  return publisherPool;
}

async function publishInvalidate(userId: string): Promise<void> {
  const pool = getPublisherPool();
  if (!pool) return;
  try {
    // pg_notify takes (channel, payload) as text and is safer than building
    // a quoted NOTIFY statement.
    await pool.query("SELECT pg_notify($1, $2)", [
      INVALIDATE_CHANNEL,
      buildPayload(userId),
    ]);
  } catch (err) {
    logger.warn(
      { err, userId, channel: INVALIDATE_CHANNEL },
      "missingCountsCache: NOTIFY publish failed",
    );
  }
}

function handleNotification(msg: pg.Notification): void {
  if (msg.channel !== INVALIDATE_CHANNEL || !msg.payload) return;
  let parsed: { userId?: unknown; sender?: unknown };
  try {
    parsed = JSON.parse(msg.payload);
  } catch {
    return;
  }
  if (typeof parsed.userId !== "string") return;
  // Ignore our own echo — local cache was cleared synchronously already.
  if (parsed.sender === INSTANCE_ID) return;
  invalidateLocal(parsed.userId);
}

async function connectListener(): Promise<void> {
  if (stopped) return;
  if (!process.env.DATABASE_URL) {
    logger.warn(
      "missingCountsCache: DATABASE_URL not set — cross-instance invalidation disabled",
    );
    return;
  }
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  client.on("notification", handleNotification);
  client.on("error", (err) => {
    logger.warn({ err }, "missingCountsCache: LISTEN client error");
    // Tear down and reconnect — node-postgres won't auto-recover a LISTEN
    // subscription after the underlying socket drops.
    scheduleReconnect();
  });
  await client.connect();
  await client.query(`LISTEN ${INVALIDATE_CHANNEL}`);
  listenClient = client;
  logger.info(
    { channel: INVALIDATE_CHANNEL, instanceId: INSTANCE_ID },
    "missingCountsCache: LISTEN started",
  );
}

function scheduleReconnect(): void {
  if (stopped) return;
  // Single-flight guard: if a reconnect is already scheduled or a connect
  // attempt is in flight, don't queue another one. Prevents a flurry of
  // overlapping reconnect attempts when the listener emits multiple errors
  // in quick succession during prolonged DB instability.
  if (reconnectTimer || listenStarting) return;
  if (listenClient) {
    const old = listenClient;
    listenClient = null;
    void old.end().catch(() => undefined);
  }
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    listenStarting = connectListener()
      .catch((err) => {
        logger.warn({ err }, "missingCountsCache: LISTEN reconnect failed");
        scheduleReconnect();
      })
      .finally(() => {
        listenStarting = null;
      });
  }, RECONNECT_DELAY_MS);
  reconnectTimer.unref?.();
}

/**
 * Start the dedicated LISTEN client. Idempotent — safe to call once at boot.
 * Without this, the local cache still works correctly; only cross-instance
 * invalidation is disabled (every instance falls back to the TTL).
 */
export function startMissingCountsCacheListener(): Promise<void> {
  if (listenStarting) return listenStarting;
  stopped = false;
  listenStarting = connectListener().catch((err) => {
    logger.warn({ err }, "missingCountsCache: initial LISTEN connect failed");
    scheduleReconnect();
  });
  return listenStarting;
}

/** Test-only: drop everything and tear down the listener. */
export function _resetMissingCountsCache(): void {
  cache.clear();
  stopped = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (listenClient) {
    const old = listenClient;
    listenClient = null;
    void old.end().catch(() => undefined);
  }
  listenStarting = null;
  if (publisherPool) {
    const old = publisherPool;
    publisherPool = null;
    void old.end().catch(() => undefined);
  }
}
