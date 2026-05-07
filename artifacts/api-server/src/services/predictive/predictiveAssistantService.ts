/**
 * Phase 20A — Predictive Assistant
 *
 * Five lightweight, deterministic predictors that surface "things the user
 * is likely to want to act on soon." Each writes/upserts rows in the
 * `predictions` table keyed by a stable per-user dedup key, so re-running
 * a predictor is idempotent (refreshes expiresAt, preserves dismissedAt).
 *
 * Hard rules:
 *   - Predictors never write to user data (groceries, calendar, etc.).
 *     They only produce a Prediction row + suggestedActions; the user
 *     (or a destructive intent gate) must confirm any action.
 *   - Every predictor is fan-outable in parallel and scoped by userId.
 *   - The Predictive Assistant is read-mostly — `runPredictions` is
 *     called from background hooks and from /predictions/active.
 */
import { and, desc, eq, gte, isNull, lte, ne, notInArray, sql } from "drizzle-orm";
import {
  db,
  predictionsTable,
  pantryItemsTable,
  groceryItemsTable,
  mealPlansTable,
  doordashOrderDraftsTable,
  type Prediction,
  type PredictionKind,
  type PredictionSeverity,
} from "@workspace/db";
import { listFrequentItems, listGroceryItems } from "../groceryService";
import {
  buildTimeline,
  findConflicts,
  findNext,
  type TimelineItem,
} from "../timeline/lifeTimelineService";
import { logger } from "../../lib/logger";

export const PREDICTION_TTL_HOURS = 24;
export const FORGOTTEN_GROCERY_MIN_OCCURRENCES = 3;
export const PANTRY_LOW_THRESHOLD = 1;

export interface SuggestedAction {
  label: string;
  kind: string;
  deepLink?: string;
  intent?: string;
  payload?: Record<string, unknown>;
}

export interface UpsertPredictionInput {
  userId: string;
  kind: PredictionKind;
  severity?: PredictionSeverity;
  title: string;
  body?: string | null;
  payload?: Record<string, unknown> | null;
  suggestedActions?: SuggestedAction[];
  linkedObjectType?: string | null;
  linkedObjectId?: string | null;
  /** Stable identifier within (userId, kind). The full dedup key is `${kind}:${slug}`. */
  slug: string;
  score?: number;
  ttlHours?: number;
}

export async function upsertPrediction(
  input: UpsertPredictionInput,
): Promise<Prediction> {
  const dedupKey = `${input.kind}:${input.slug}`;
  const expiresAt = new Date(
    Date.now() + (input.ttlHours ?? PREDICTION_TTL_HOURS) * 3600_000,
  );
  const values = {
    userId: input.userId,
    kind: input.kind,
    severity: input.severity ?? "info",
    title: input.title,
    body: input.body ?? null,
    payload: input.payload ?? null,
    suggestedActions: input.suggestedActions ?? null,
    linkedObjectType: input.linkedObjectType ?? null,
    linkedObjectId: input.linkedObjectId ?? null,
    dedupKey,
    expiresAt,
    score: input.score ?? 0,
    source: "ai" as const,
  };

  const [row] = await db
    .insert(predictionsTable)
    .values(values)
    .onConflictDoUpdate({
      target: [predictionsTable.userId, predictionsTable.dedupKey],
      set: {
        severity: values.severity,
        title: values.title,
        body: values.body,
        payload: values.payload,
        suggestedActions: values.suggestedActions,
        linkedObjectType: values.linkedObjectType,
        linkedObjectId: values.linkedObjectId,
        expiresAt: values.expiresAt,
        score: values.score,
        // Refresh — but DON'T clear dismissedAt so a dismissed prediction
        // stays dismissed until it expires & is cleaned up.
        updatedAt: new Date(),
      },
    })
    .returning();
  return row!;
}

export async function listActivePredictions(
  userId: string,
  opts: { limit?: number; kinds?: PredictionKind[] } = {},
): Promise<Prediction[]> {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
  const conds = [
    eq(predictionsTable.userId, userId),
    isNull(predictionsTable.deletedAt),
    isNull(predictionsTable.dismissedAt),
    gte(predictionsTable.expiresAt, new Date()),
  ];
  // Note: kind filter handled in JS to keep this query simple.
  const rows = await db
    .select()
    .from(predictionsTable)
    .where(and(...conds))
    .orderBy(
      sql`CASE ${predictionsTable.severity} WHEN 'critical' THEN 0 WHEN 'warn' THEN 1 ELSE 2 END`,
      desc(predictionsTable.score),
      desc(predictionsTable.createdAt),
    )
    .limit(limit * 2);
  const filtered = opts.kinds
    ? rows.filter((r) => opts.kinds!.includes(r.kind as PredictionKind))
    : rows;
  return filtered.slice(0, limit);
}

export async function dismissPrediction(
  userId: string,
  predictionId: string,
): Promise<Prediction | null> {
  const [row] = await db
    .update(predictionsTable)
    .set({ dismissedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(predictionsTable.id, predictionId),
        eq(predictionsTable.userId, userId),
      ),
    )
    .returning();
  return row ?? null;
}

export async function cleanupExpiredPredictions(): Promise<number> {
  const result = await db
    .delete(predictionsTable)
    .where(lte(predictionsTable.expiresAt, new Date()))
    .returning({ id: predictionsTable.id });
  if (result.length > 0) {
    logger.info({ count: result.length }, "predictions.cleanup");
  }
  return result.length;
}

// ─── Predictors ───────────────────────────────────────────────────────────────

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
}

/**
 * P1 — Forgotten groceries: items the user buys often (>= MIN occurrences) but
 * which are not currently on any active (non-purchased) list.
 */
export async function predictForgottenGroceries(
  userId: string,
): Promise<Prediction[]> {
  const frequent = await listFrequentItems(userId, 50);
  const candidates = frequent.filter(
    (f) => f.purchaseCount >= FORGOTTEN_GROCERY_MIN_OCCURRENCES,
  );
  if (candidates.length === 0) return [];

  const activeRows = await db
    .select({ name: groceryItemsTable.name })
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.purchased, 0),
        isNull(groceryItemsTable.deletedAt),
      ),
    );
  const activeNames = new Set(activeRows.map((r) => r.name.toLowerCase().trim()));

  const out: Prediction[] = [];
  for (const c of candidates) {
    const key = c.name.toLowerCase().trim();
    if (activeNames.has(key)) continue;
    const row = await upsertPrediction({
      userId,
      kind: "forgotten_grocery",
      severity: "info",
      title: `You usually buy ${c.name}`,
      body: `Purchased ${c.purchaseCount} times. Not on any current list.`,
      payload: {
        itemName: c.name,
        purchaseCount: c.purchaseCount,
        lastPurchasedAt: c.lastPurchasedAt
          ? new Date(c.lastPurchasedAt).toISOString()
          : null,
        unit: c.unit,
        categoryName: c.categoryName,
      },
      suggestedActions: [
        {
          label: `Add ${c.name} to groceries`,
          kind: "add_grocery",
          intent: "add_grocery_item",
          payload: { name: c.name, unit: c.unit ?? null },
        },
      ],
      slug: slug(`forgotten_${c.name}`),
      score: c.purchaseCount,
    });
    out.push(row);
  }
  return out;
}

/**
 * P2 — Pantry depletion: items at or below LOW_THRESHOLD.
 */
export async function predictPantryDepletion(
  userId: string,
): Promise<Prediction[]> {
  const rows = await db
    .select()
    .from(pantryItemsTable)
    .where(
      and(
        eq(pantryItemsTable.userId, userId),
        isNull(pantryItemsTable.deletedAt),
        lte(pantryItemsTable.quantity, PANTRY_LOW_THRESHOLD),
      ),
    );

  const out: Prediction[] = [];
  for (const p of rows) {
    const row = await upsertPrediction({
      userId,
      kind: "pantry_depletion",
      severity: p.quantity <= 0 ? "warn" : "info",
      title: `Low on ${p.name}`,
      body: `Pantry shows ${p.quantity}${p.unit ? ` ${p.unit}` : ""} left.`,
      payload: {
        pantryItemId: p.id,
        name: p.name,
        quantity: p.quantity,
        unit: p.unit,
        location: p.location,
      },
      linkedObjectType: "pantry_item",
      linkedObjectId: p.id,
      suggestedActions: [
        {
          label: `Add ${p.name} to groceries`,
          kind: "add_grocery",
          intent: "add_grocery_item",
          payload: { name: p.name, unit: p.unit ?? null },
        },
      ],
      slug: slug(`pantry_${p.id}`),
      score: Math.max(0, Math.round((PANTRY_LOW_THRESHOLD - p.quantity) * 10)),
    });
    out.push(row);
  }
  return out;
}

/**
 * P3 — Lateness: the next event whose `leaveBy` has already passed (`now`),
 * but the event itself hasn't started yet. Critical severity.
 */
export async function predictLateness(
  userId: string,
  now: Date = new Date(),
): Promise<Prediction[]> {
  const horizon = new Date(now.getTime() + 6 * 3600_000); // next 6h
  const timeline = await buildTimeline(userId, {
    from: now,
    to: horizon,
    kinds: ["event"],
  });
  const next = findNext(timeline.items, { after: now, kinds: ["event"] });
  if (!next || !next.leaveBy) return [];
  const leaveByTs = new Date(next.leaveBy).getTime();
  if (leaveByTs > now.getTime()) return []; // not late yet
  const startTs = new Date(next.at).getTime();
  if (startTs <= now.getTime()) return []; // already started — different problem

  const lateMin = Math.round((now.getTime() - leaveByTs) / 60_000);
  const row = await upsertPrediction({
    userId,
    kind: "lateness",
    severity: "critical",
    title: `Running late for ${next.title}`,
    body: `You needed to leave ${lateMin} min ago${next.location ? ` for ${next.location}` : ""}.`,
    payload: {
      eventId: next.objectId,
      startsAt: next.at,
      leaveBy: next.leaveBy,
      lateMin,
      location: next.location,
    },
    linkedObjectType: "calendar_event",
    linkedObjectId: next.objectId,
    suggestedActions: [
      ...(next.nav?.waze
        ? [
            {
              label: "Open in Waze",
              kind: "navigate",
              deepLink: next.nav.waze,
              intent: "navigate_to",
              payload: { provider: "waze", address: next.location },
            },
          ]
        : []),
      ...(next.nav?.googleMaps
        ? [
            {
              label: "Open in Google Maps",
              kind: "navigate",
              deepLink: next.nav.googleMaps,
              intent: "navigate_to",
              payload: { provider: "google_maps", address: next.location },
            },
          ]
        : []),
      {
        label: "Run 'I'm running late'",
        kind: "orchestrate",
        intent: "running_late",
        payload: { eventId: next.objectId },
      },
    ],
    slug: slug(`late_${next.objectId}`),
    score: lateMin,
    ttlHours: 2,
  });
  return [row];
}

/**
 * P4 — Schedule conflicts: events overlapping in time over today + tomorrow.
 */
export async function predictScheduleConflicts(
  userId: string,
  now: Date = new Date(),
): Promise<Prediction[]> {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 2);

  const timeline = await buildTimeline(userId, {
    from: start,
    to: end,
    kinds: ["event"],
  });
  const conflicts = findConflicts(timeline.items);
  const out: Prediction[] = [];
  for (const c of conflicts) {
    const ids = [c.a.objectId, c.b.objectId].sort();
    const row = await upsertPrediction({
      userId,
      kind: "schedule_conflict",
      severity: c.overlapMin >= 30 ? "warn" : "info",
      title: `Conflict: ${c.a.title} ↔ ${c.b.title}`,
      body: `Overlap of ${c.overlapMin} min.`,
      payload: {
        a: { id: c.a.objectId, title: c.a.title, at: c.a.at },
        b: { id: c.b.objectId, title: c.b.title, at: c.b.at },
        overlapMin: c.overlapMin,
      },
      linkedObjectType: "calendar_event",
      linkedObjectId: c.a.objectId,
      suggestedActions: [
        {
          label: "Open first event",
          kind: "open",
          deepLink: c.a.deepLink,
        },
        {
          label: "Open second event",
          kind: "open",
          deepLink: c.b.deepLink,
        },
      ],
      slug: `conflict_${ids[0]}_${ids[1]}`,
      score: c.overlapMin,
    });
    out.push(row);
  }
  return out;
}

/**
 * P5 — Missing meal plan: today has dinner-time events scheduled but no
 * meal_plan covers this week AND no active doordash draft.
 */
export async function predictMissingMealPlan(
  userId: string,
  now: Date = new Date(),
): Promise<Prediction[]> {
  // Determine start of this week (Sunday UTC) for meal_plan match.
  const today = new Date(now);
  today.setUTCHours(0, 0, 0, 0);
  const dow = today.getUTCDay(); // 0=Sun
  const weekStart = new Date(today);
  weekStart.setUTCDate(today.getUTCDate() - dow);
  const weekStartIso = weekStart.toISOString().slice(0, 10);

  const [plansRow] = await db
    .select({ id: mealPlansTable.id })
    .from(mealPlansTable)
    .where(
      and(
        eq(mealPlansTable.userId, userId),
        eq(mealPlansTable.weekStart, weekStartIso),
        isNull(mealPlansTable.deletedAt),
      ),
    )
    .limit(1);
  if (plansRow) return [];

  // Active doordash draft = no handoff yet, not canceled.
  const [activeDraft] = await db
    .select({ id: doordashOrderDraftsTable.id })
    .from(doordashOrderDraftsTable)
    .where(
      and(
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
        isNull(doordashOrderDraftsTable.handoffAt),
        ne(doordashOrderDraftsTable.status, "canceled"),
      ),
    )
    .limit(1);
  if (activeDraft) return [];

  // Look for an event that overlaps the 5–9pm dinner window today.
  const dinnerStart = new Date(today);
  dinnerStart.setUTCHours(17, 0, 0, 0);
  const dinnerEnd = new Date(today);
  dinnerEnd.setUTCHours(21, 0, 0, 0);
  const timeline = await buildTimeline(userId, {
    from: dinnerStart,
    to: dinnerEnd,
    kinds: ["event"],
  });
  const dinnerWindowEvent = timeline.items.find(
    (i: TimelineItem) => i.kind === "event",
  );

  // If no events today AND no plan, surface a softer prompt anyway.
  const row = await upsertPrediction({
    userId,
    kind: "missing_meal_plan",
    severity: dinnerWindowEvent ? "warn" : "info",
    title: "No meal plan for this week",
    body: dinnerWindowEvent
      ? `You have "${dinnerWindowEvent.title}" tonight and no dinner planned.`
      : "Want to plan meals for the week?",
    payload: {
      weekStart: weekStartIso,
      hasDinnerEvent: !!dinnerWindowEvent,
      dinnerEvent: dinnerWindowEvent
        ? { id: dinnerWindowEvent.objectId, title: dinnerWindowEvent.title }
        : null,
    },
    suggestedActions: [
      {
        label: "Suggest a meal",
        kind: "orchestrate",
        intent: "suggest_meal",
      },
      {
        label: "Open meal planner",
        kind: "open",
        deepLink: "lifeflow://meals",
      },
    ],
    slug: `missing_meal_${weekStartIso}`,
    score: dinnerWindowEvent ? 50 : 10,
    ttlHours: 12,
  });
  return [row];
}

// ─── Fan-out ──────────────────────────────────────────────────────────────────

export interface RunPredictionsResult {
  predictions: Prediction[];
  errors: Array<{ predictor: string; message: string }>;
}

const PREDICTORS = [
  ["forgotten_groceries", predictForgottenGroceries, "forgotten_grocery"],
  ["pantry_depletion", predictPantryDepletion, "pantry_depletion"],
  ["lateness", predictLateness, "lateness"],
  ["schedule_conflicts", predictScheduleConflicts, "schedule_conflict"],
  ["missing_meal_plan", predictMissingMealPlan, "missing_meal_plan"],
] as const;

/**
 * Reconciliation: after a predictor runs, remove any prior non-dismissed rows
 * of the same kind for the user whose dedupKey is no longer being produced.
 * Dismissed rows are intentionally left alone (the user explicitly silenced them).
 */
async function reconcilePredictorKind(
  userId: string,
  kind: string,
  liveDedupKeys: string[],
): Promise<void> {
  const baseWhere = and(
    eq(predictionsTable.userId, userId),
    eq(predictionsTable.kind, kind),
    isNull(predictionsTable.dismissedAt),
  );
  const where =
    liveDedupKeys.length === 0
      ? baseWhere
      : and(baseWhere, notInArray(predictionsTable.dedupKey, liveDedupKeys));
  await db.delete(predictionsTable).where(where);
}

export async function runPredictions(
  userId: string,
): Promise<RunPredictionsResult> {
  const out: RunPredictionsResult = { predictions: [], errors: [] };
  const settled = await Promise.allSettled(
    PREDICTORS.map(([_, fn]) => fn(userId)),
  );
  for (let i = 0; i < settled.length; i++) {
    const name = PREDICTORS[i]![0];
    const kind = PREDICTORS[i]![2];
    const result = settled[i]!;
    if (result.status === "fulfilled") {
      out.predictions.push(...result.value);
      // Reconcile: drop any stale, non-dismissed rows of this kind whose
      // dedupKey no longer appears in the latest predictor output.
      const liveKeys = result.value.map((p) => p.dedupKey);
      await reconcilePredictorKind(userId, kind, liveKeys).catch((err) =>
        logger.warn({ userId, kind, err }, "predictor.reconcile.failed"),
      );
    } else {
      const message =
        result.reason instanceof Error
          ? result.reason.message
          : String(result.reason);
      out.errors.push({ predictor: name, message });
      logger.warn(
        { userId, predictor: name, err: result.reason },
        "predictor.failed",
      );
    }
  }
  return out;
}

/** Fire-and-forget runner for hooks; never throws. */
export function runPredictionsSilent(userId: string): void {
  void runPredictions(userId).catch((err) =>
    logger.warn({ userId, err }, "runPredictions failed"),
  );
}

/**
 * Re-runs only the calendar-impacted predictors (conflicts + lateness).
 * Used as a lightweight hook after calendar mutations so we don't fan out
 * across pantry/groceries/meal-plan for every event change. Logs per-predictor
 * failures explicitly (Promise.allSettled never rejects, so a top-level
 * .catch would be dead code).
 */
export function runCalendarImpactedPredictionsSilent(userId: string): void {
  const jobs: Array<{ kind: string; fn: () => Promise<Prediction[]> }> = [
    { kind: "schedule_conflict", fn: () => predictScheduleConflicts(userId) },
    { kind: "lateness", fn: () => predictLateness(userId) },
  ];
  void Promise.allSettled(jobs.map((j) => j.fn())).then((settled) => {
    for (let i = 0; i < settled.length; i++) {
      const job = jobs[i]!;
      const result = settled[i]!;
      if (result.status === "fulfilled") {
        const liveKeys = result.value.map((p) => p.dedupKey);
        void reconcilePredictorKind(userId, job.kind, liveKeys).catch((err) =>
          logger.warn(
            { userId, kind: job.kind, err },
            "predictor.reconcile.failed",
          ),
        );
      } else {
        logger.warn(
          { userId, kind: job.kind, err: result.reason },
          "calendarImpactedPredictor.failed",
        );
      }
    }
  });
}
