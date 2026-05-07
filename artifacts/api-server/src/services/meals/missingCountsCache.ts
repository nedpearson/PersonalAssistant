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
 * The cache is intentionally process-local: there is no cross-instance fan-out.
 * Stale reads after a deploy are bounded by `TTL_MS`.
 */

const TTL_MS = 5 * 60 * 1000; // 5 minutes
const MAX_KEYS_PER_USER = 32;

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

export function invalidateMissingCountsCache(userId: string): void {
  cache.delete(userId);
}

/** Test-only: drop everything. */
export function _resetMissingCountsCache(): void {
  cache.clear();
}
