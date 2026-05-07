import {
  db,
  pantryItemsTable,
  groceryItemsTable,
  recipesTable,
  recipeIngredientsTable,
  type Recipe,
  type RecipeIngredient,
} from "@workspace/db";
import { and, eq, ilike, inArray, isNull } from "drizzle-orm";
import { getRecipe, type RecipeWithIngredients } from "./recipeService";
import { createGroceryItem, getOrCreateDefaultList } from "../groceryService";
import { buildDoorDashGroceryDraft } from "../doordash/doordashGroceryAgent";
import {
  buildRecipeIdsKey,
  getCachedMissingCounts,
  invalidateMissingCountsCache,
  setCachedMissingCounts,
} from "./missingCountsCache";
import {
  listPantryStaples,
  normalizeStapleName,
  recordPantryStaples,
} from "../personalization/pantryStaplesService";

/**
 * Load the user's learned "pantry staples" as a Set of normalized names.
 * Used by the DoorDash flows to silently skip ingredients the user has
 * previously marked as staples (mirrors the grocery preview UI's client-side
 * behavior, but applied server-side so the bulk DoorDash flow and the
 * single-recipe DoorDash CTA — neither of which has a preview UI today —
 * also honor the learning).
 */
async function loadStapleNameSet(userId: string): Promise<Set<string>> {
  const staples = await listPantryStaples(userId);
  return new Set(staples.map((s) => s.name));
}

/**
 * Returns the set of normalized ingredient names already staged for this
 * recipe in the user's default grocery list (we tag each staged item with
 * `from recipe: <name>` in `notes`). Used to dedupe repeated invocations of
 * pushMissingToGroceries / pushMissingToDoordash.
 */
async function findAlreadyStagedNames(
  userId: string,
  listId: string,
  recipeName: string,
): Promise<Set<string>> {
  const rows = await db
    .select({ name: groceryItemsTable.name })
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.listId, listId),
        eq(groceryItemsTable.mealGenerated, 1),
        eq(groceryItemsTable.purchased, 0),
        isNull(groceryItemsTable.deletedAt),
        ilike(groceryItemsTable.notes, `%from recipe: ${recipeName}%`),
      ),
    );
  return new Set(rows.map((r) => r.name.toLowerCase().trim()));
}

export interface MissingIngredient {
  name: string;
  quantity: number;
  unit: string | null;
  inPantry: boolean;
  pantryQuantity: number | null;
}

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export type PantryIndex = Map<string, { quantity: number; unit: string | null }>;

/**
 * Pre-build a pantry index for the user. Used by callers that diff multiple
 * recipes against the same pantry (Phase 15 cookableRecipesService) so we
 * don't re-query pantry_items per recipe.
 */
export async function loadPantryIndex(userId: string): Promise<PantryIndex> {
  const pantry = await db
    .select()
    .from(pantryItemsTable)
    .where(and(eq(pantryItemsTable.userId, userId), isNull(pantryItemsTable.deletedAt)));

  const pantryByNorm: PantryIndex = new Map();
  for (const p of pantry) {
    const key = normalize(p.name);
    if (!key) continue;
    const prior = pantryByNorm.get(key);
    pantryByNorm.set(key, {
      quantity: (prior?.quantity ?? 0) + (p.quantity ?? 0),
      unit: p.unit ?? prior?.unit ?? null,
    });
  }
  return pantryByNorm;
}

/**
 * Pure diff against a pre-loaded pantry index. Same matching rules as
 * `diffIngredientsAgainstPantry` but does no DB I/O.
 */
export function diffIngredientsAgainstIndex(
  ingredients: RecipeIngredient[],
  pantryByNorm: PantryIndex,
): MissingIngredient[] {
  const missing: MissingIngredient[] = [];
  for (const ing of ingredients) {
    const ingKey = normalize(ing.name);
    if (!ingKey) continue;

    let bestMatch: { quantity: number; unit: string | null } | null = null;
    for (const [pKey, pVal] of pantryByNorm) {
      if (pKey === ingKey || pKey.includes(ingKey) || ingKey.includes(pKey)) {
        bestMatch = pVal;
        break;
      }
    }

    const required = ing.quantity ?? 1;
    const haveEnough =
      bestMatch !== null &&
      (!ing.unit || !bestMatch.unit || ing.unit === bestMatch.unit) &&
      bestMatch.quantity >= required;

    if (!haveEnough) {
      missing.push({
        name: ing.name,
        quantity: required,
        unit: ing.unit ?? null,
        inPantry: bestMatch !== null,
        pantryQuantity: bestMatch?.quantity ?? null,
      });
    }
  }
  return missing;
}

/**
 * Naive ingredient match: an ingredient is "in pantry" when normalized name
 * is a substring of (or contains) a pantry item's normalized name AND the
 * pantry quantity meets/exceeds the recipe's requirement (when units agree
 * or when no unit is specified). This is intentionally conservative — if
 * unsure, we treat it as missing so the user is not stranded.
 */
export async function diffIngredientsAgainstPantry(
  userId: string,
  ingredients: RecipeIngredient[],
): Promise<MissingIngredient[]> {
  const pantryByNorm = await loadPantryIndex(userId);
  return diffIngredientsAgainstIndex(ingredients, pantryByNorm);
}

export interface RecipeMissingCount {
  recipeId: string;
  missingCount: number;
}

/**
 * Bulk version of `getMissingForRecipe` optimized for callers that only need
 * the count of missing ingredients per recipe (e.g. meal planner slot badges).
 *
 * Loads the pantry index once, fetches all recipe ingredients in a single
 * `WHERE recipeId IN (...)` query (scoped to the user), groups in memory, and
 * returns one `{recipeId, missingCount}` row per valid recipe. Recipe ids that
 * are not owned by the user (or have been deleted) are silently dropped.
 */
export async function getMissingCountsForRecipeIds(
  userId: string,
  recipeIds: string[],
): Promise<RecipeMissingCount[]> {
  const uniqueIds = Array.from(new Set(recipeIds));
  if (uniqueIds.length === 0) return [];

  const cacheKey = buildRecipeIdsKey(uniqueIds);
  const cached = getCachedMissingCounts(userId, cacheKey);
  if (cached) return cached;

  const ownedRows = await db
    .select({ id: recipesTable.id })
    .from(recipesTable)
    .where(
      and(
        eq(recipesTable.userId, userId),
        isNull(recipesTable.deletedAt),
        inArray(recipesTable.id, uniqueIds),
      ),
    );
  const ownedIds = ownedRows.map((r) => r.id);
  if (ownedIds.length === 0) return [];

  const [pantryByNorm, allIngredients] = await Promise.all([
    loadPantryIndex(userId),
    db
      .select()
      .from(recipeIngredientsTable)
      .where(
        and(
          eq(recipeIngredientsTable.userId, userId),
          isNull(recipeIngredientsTable.deletedAt),
          inArray(recipeIngredientsTable.recipeId, ownedIds),
        ),
      ),
  ]);

  const byRecipe = new Map<string, RecipeIngredient[]>();
  for (const id of ownedIds) byRecipe.set(id, []);
  for (const ing of allIngredients) {
    const list = byRecipe.get(ing.recipeId);
    if (list) list.push(ing);
  }

  const counts = ownedIds.map((id) => ({
    recipeId: id,
    missingCount: diffIngredientsAgainstIndex(byRecipe.get(id) ?? [], pantryByNorm).length,
  }));
  setCachedMissingCounts(userId, cacheKey, counts);
  return counts;
}

export async function getMissingForRecipe(
  userId: string,
  recipeId: string,
): Promise<{ recipe: RecipeWithIngredients; missing: MissingIngredient[] } | null> {
  const recipe = await getRecipe(userId, recipeId);
  if (!recipe) return null;
  const missing = await diffIngredientsAgainstPantry(userId, recipe.ingredients);
  return { recipe, missing };
}

export interface PushToGroceriesResult {
  status: "added" | "nothing_missing";
  listId: string;
  addedCount: number;
  itemIds: string[];
  missing: MissingIngredient[];
  /**
   * Number of missing ingredients silently dropped because the caller passed
   * `recordSkippedAsStaples: true` along with an `onlyNames` allow-list and
   * those names were learned-as-staples (i.e. the user explicitly unchecked
   * them in the preview). 0 in the legacy / no-allow-list flow.
   */
  skippedStapleCount: number;
  /**
   * Distinct original names of the skipped staples (same gating as
   * `skippedStapleCount`). Surfaced in the client toast so the silent
   * learning isn't invisible.
   */
  skippedStapleNames: string[];
}

export async function pushMissingToGroceries(
  userId: string,
  recipeId: string,
  source: "web" | "mobile" | "siri" | "ai" | "google" | "system" = "web",
  opts: { onlyNames?: string[] | null; recordSkippedAsStaples?: boolean } = {},
): Promise<PushToGroceriesResult | null> {
  const data = await getMissingForRecipe(userId, recipeId);
  if (!data) return null;
  const list = await getOrCreateDefaultList(userId);
  // Optional allow-list filter: only send items whose normalized (lowercase,
  // trimmed) name appears in `onlyNames`. When omitted/null/empty-array we
  // fall back to "send everything" — same behavior as before this option
  // existed. Empty allow-list is treated as "user unchecked everything".
  const allow: Set<string> | null =
    opts.onlyNames && opts.onlyNames.length > 0
      ? new Set(opts.onlyNames.map((n) => n.toLowerCase().trim()))
      : opts.onlyNames && opts.onlyNames.length === 0
        ? new Set<string>()
        : null;
  const filteredMissing = allow === null
    ? data.missing
    : data.missing.filter((m) => allow.has(m.name.toLowerCase().trim()));
  // When the caller opts in (preview UI), treat anything the user explicitly
  // unchecked as a learned "pantry staple" so future previews start with it
  // pre-unchecked. Fire-and-forget — never blocks or fails the request.
  // Names dropped specifically because the caller is recording them as
  // staples — surfaced back to the client so the toast can list them. We
  // intentionally only populate this when `recordSkippedAsStaples` is true so
  // the legacy callers see `[]` (matches their existing behavior).
  let skippedStapleNames: string[] = [];
  if (opts.recordSkippedAsStaples && allow !== null) {
    const skipped = data.missing
      .filter((m) => !allow.has(m.name.toLowerCase().trim()))
      .map((m) => m.name);
    skippedStapleNames = skipped;
    if (skipped.length > 0) {
      void recordPantryStaples(userId, skipped, {
        source: "explicit",
        rowSource: source === "ai" || source === "google" ? "system" : source,
      });
    }
  }
  if (filteredMissing.length === 0) {
    return {
      status: "nothing_missing",
      listId: list.id,
      addedCount: 0,
      itemIds: [],
      missing: data.missing,
      skippedStapleCount: skippedStapleNames.length,
      skippedStapleNames,
    };
  }
  const alreadyStaged = await findAlreadyStagedNames(userId, list.id, data.recipe.name);
  const itemIds: string[] = [];
  for (const m of filteredMissing) {
    if (alreadyStaged.has(m.name.toLowerCase().trim())) continue;
    const created = await createGroceryItem(userId, {
      listId: list.id,
      name: m.name,
      quantity: m.quantity,
      unit: m.unit ?? undefined,
      mealGenerated: true,
      notes: `from recipe: ${data.recipe.name}`,
    });
    if (created?.id) itemIds.push(created.id);
  }
  // Caller-supplied source is currently informational; createGroceryItem hard-codes "web".
  // If/when groceryService accepts a source param, plumb it through here.
  void source;
  invalidateMissingCountsCache(userId);
  return {
    status: "added",
    listId: list.id,
    addedCount: itemIds.length,
    itemIds,
    missing: data.missing,
    skippedStapleCount: skippedStapleNames.length,
    skippedStapleNames,
  };
}

export interface BulkPushRecipeResult {
  recipeId: string;
  recipeName: string;
  status: "added" | "nothing_missing" | "not_found";
  addedCount: number;
  itemIds: string[];
  missing: MissingIngredient[];
}

export interface BulkPushToGroceriesResult {
  listId: string;
  totalAdded: number;
  results: BulkPushRecipeResult[];
}

/**
 * Bulk version of `pushMissingToGroceries` that stages missing ingredients for
 * many recipes against the same pantry/list in a single round-trip:
 *
 *   - one pantry index load
 *   - one `WHERE recipeId IN (...)` ingredients query (scoped to user)
 *   - one default-list lookup
 *   - one staged-names lookup across the entire list (grouped in memory by
 *     parsing the `from recipe: <name>` notes tag)
 *   - one batched `INSERT … VALUES (…), (…), …` for every new grocery item
 *
 * Recipe ids that are not owned by the user (or have been deleted) come back
 * with `status: "not_found"` so the caller can render a single accurate toast.
 * Per-recipe `pushMissingToGroceries` is preserved for single-slot callers.
 */
export async function pushMissingToGroceriesBulk(
  userId: string,
  recipeIds: string[],
  source: "web" | "mobile" | "siri" | "ai" | "google" | "system" = "web",
): Promise<BulkPushToGroceriesResult> {
  const uniqueIds = Array.from(new Set(recipeIds));
  if (uniqueIds.length === 0) {
    const list = await getOrCreateDefaultList(userId);
    return { listId: list.id, totalAdded: 0, results: [] };
  }

  const ownedRecipes = await db
    .select()
    .from(recipesTable)
    .where(
      and(
        eq(recipesTable.userId, userId),
        isNull(recipesTable.deletedAt),
        inArray(recipesTable.id, uniqueIds),
      ),
    );
  const ownedIds = ownedRecipes.map((r) => r.id);
  const recipesById = new Map<string, Recipe>(ownedRecipes.map((r) => [r.id, r]));

  const [pantryByNorm, allIngredients, list] = await Promise.all([
    loadPantryIndex(userId),
    ownedIds.length === 0
      ? Promise.resolve([] as RecipeIngredient[])
      : db
          .select()
          .from(recipeIngredientsTable)
          .where(
            and(
              eq(recipeIngredientsTable.userId, userId),
              isNull(recipeIngredientsTable.deletedAt),
              inArray(recipeIngredientsTable.recipeId, ownedIds),
            ),
          ),
    getOrCreateDefaultList(userId),
  ]);

  const ingByRecipe = new Map<string, RecipeIngredient[]>();
  for (const id of ownedIds) ingByRecipe.set(id, []);
  for (const ing of allIngredients) ingByRecipe.get(ing.recipeId)?.push(ing);

  type Plan =
    | { kind: "ok"; recipeId: string; recipeName: string; missing: MissingIngredient[]; toInsert: MissingIngredient[] }
    | { kind: "not_found"; recipeId: string };

  // Staged-names lookup + insert run inside one transaction so concurrent
  // bulk pushes can't double-stage the same items between the dedupe read
  // and the batched insert.
  const { plans, inserted, insertOwners } = await db.transaction(async (tx) => {
    const stagedRows = await tx
      .select({ name: groceryItemsTable.name, notes: groceryItemsTable.notes })
      .from(groceryItemsTable)
      .where(
        and(
          eq(groceryItemsTable.userId, userId),
          eq(groceryItemsTable.listId, list.id),
          eq(groceryItemsTable.mealGenerated, 1),
          eq(groceryItemsTable.purchased, 0),
          isNull(groceryItemsTable.deletedAt),
        ),
      );
    const stagedByRecipeName = new Map<string, Set<string>>();
    for (const row of stagedRows) {
      const m = row.notes?.match(/from recipe:\s*(.+?)\s*$/im);
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      if (!stagedByRecipeName.has(key)) stagedByRecipeName.set(key, new Set());
      stagedByRecipeName.get(key)!.add(row.name.toLowerCase().trim());
    }

    const plans: Plan[] = uniqueIds.map((id) => {
      const recipe = recipesById.get(id);
      if (!recipe) return { kind: "not_found", recipeId: id };
      const missing = diffIngredientsAgainstIndex(ingByRecipe.get(id) ?? [], pantryByNorm);
      const stagedNames = stagedByRecipeName.get(recipe.name.toLowerCase()) ?? new Set<string>();
      const toInsert = missing.filter((m) => !stagedNames.has(m.name.toLowerCase().trim()));
      return { kind: "ok", recipeId: id, recipeName: recipe.name, missing, toInsert };
    });

    const inserts: (typeof groceryItemsTable.$inferInsert)[] = [];
    const insertOwners: number[] = [];
    for (let idx = 0; idx < plans.length; idx++) {
      const p = plans[idx];
      if (p.kind !== "ok") continue;
      for (const m of p.toInsert) {
        inserts.push({
          userId,
          listId: list.id,
          name: m.name,
          quantity: m.quantity,
          unit: m.unit ?? null,
          notes: `from recipe: ${p.recipeName}`,
          mealGenerated: 1,
          source,
        });
        insertOwners.push(idx);
      }
    }

    let inserted: { id: string }[] = [];
    if (inserts.length > 0) {
      inserted = await tx
        .insert(groceryItemsTable)
        .values(inserts)
        .returning({ id: groceryItemsTable.id });
    }
    return { plans, inserted, insertOwners };
  });

  const itemIdsByPlanIdx = new Map<number, string[]>();
  for (let i = 0; i < inserted.length; i++) {
    const ownerIdx = insertOwners[i]!;
    if (!itemIdsByPlanIdx.has(ownerIdx)) itemIdsByPlanIdx.set(ownerIdx, []);
    itemIdsByPlanIdx.get(ownerIdx)!.push(inserted[i].id);
  }

  let totalAdded = 0;
  const results: BulkPushRecipeResult[] = plans.map((p, idx) => {
    if (p.kind === "not_found") {
      return { recipeId: p.recipeId, recipeName: "", status: "not_found", addedCount: 0, itemIds: [], missing: [] };
    }
    const itemIds = itemIdsByPlanIdx.get(idx) ?? [];
    totalAdded += itemIds.length;
    const status: BulkPushRecipeResult["status"] = p.missing.length === 0 ? "nothing_missing" : "added";
    return { recipeId: p.recipeId, recipeName: p.recipeName, status, addedCount: itemIds.length, itemIds, missing: p.missing };
  });

  return { listId: list.id, totalAdded, results };
}

export interface BulkPushToDoordashRecipeResult {
  recipeId: string;
  recipeName: string;
  status: "added" | "nothing_missing" | "not_found";
  addedCount: number;
  itemIds: string[];
  missing: MissingIngredient[];
}

export interface BulkPushToDoordashResult {
  status: "draft" | "nothing_missing";
  listId: string;
  draftId: string | null;
  itemCount: number;
  storeName: string | null;
  deepLinkUrl: string | null;
  totalAdded: number;
  /**
   * Total number of missing ingredients that were silently dropped because the
   * user has previously marked them as a learned pantry staple. Only non-zero
   * when the caller did NOT pass an explicit `onlyNames` allow-list (i.e. the
   * legacy / no-preview flow). Surfaces in the client toast as a "you usually
   * have this — skipped N" hint so the learning is visible.
   */
  skippedStapleCount: number;
  /**
   * Distinct (case-insensitive de-duped) names of the staples that were
   * silently filtered. Same gating as `skippedStapleCount` — only non-empty
   * when no `onlyNames` allow-list was supplied. Surfaces on the draft detail
   * UI so the learning stays discoverable after the toast disappears.
   */
  skippedStapleNames: string[];
  results: BulkPushToDoordashRecipeResult[];
  spokenReply: string;
}

/**
 * Bulk version of `pushMissingToDoordash` that stages missing ingredients for
 * many recipes against the same pantry/list and then builds ONE DoorDash
 * grocery draft from the combined pending list.
 *
 * Mirrors `pushMissingToGroceriesBulk` for staging (single pantry index load,
 * single ingredients query, single staged-names lookup, single batched insert
 * inside one transaction) and then runs `buildDoorDashGroceryDraft` exactly
 * once so a whole week's worth of recipes lands in a single draft.
 *
 * Per-recipe `pushMissingToDoordash` is preserved for single-slot callers.
 */
export async function pushMissingToDoordashBulk(
  userId: string,
  recipeIds: string[],
  opts: {
    deliveryAddress?: string | null;
    source?: "siri" | "web" | "mobile";
    onlyNames?: string[] | null;
    recordSkippedAsStaples?: boolean;
  } = {},
): Promise<BulkPushToDoordashResult> {
  const source: "siri" | "web" | "mobile" = opts.source ?? "web";
  const uniqueIds = Array.from(new Set(recipeIds));
  // Optional flat allow-list applied across all recipes in this bulk push.
  // Same semantics as the per-recipe variant: null/undefined = send all,
  // empty array = send none.
  const allow: Set<string> | null =
    opts.onlyNames && opts.onlyNames.length > 0
      ? new Set(opts.onlyNames.map((n) => n.toLowerCase().trim()))
      : opts.onlyNames && opts.onlyNames.length === 0
        ? new Set<string>()
        : null;

  if (uniqueIds.length === 0) {
    const list = await getOrCreateDefaultList(userId);
    return {
      status: "nothing_missing",
      listId: list.id,
      draftId: null,
      itemCount: 0,
      storeName: null,
      deepLinkUrl: null,
      totalAdded: 0,
      skippedStapleCount: 0,
      skippedStapleNames: [],
      results: [],
      spokenReply: "No recipes selected.",
    };
  }

  // Empty allow-list ([] explicitly passed) means "send none" — short-circuit
  // before building a draft. Mirrors the single-recipe pushMissingToDoordash
  // semantics. We still compute missing items first when the caller opted
  // into staple learning, so unchecked items in this all-unchecked path are
  // recorded as "you usually have this" hints for next time.
  if (allow !== null && allow.size === 0) {
    const list = await getOrCreateDefaultList(userId);
    if (opts.recordSkippedAsStaples) {
      try {
        const ownedRecipes = await db
          .select({ id: recipesTable.id })
          .from(recipesTable)
          .where(
            and(
              eq(recipesTable.userId, userId),
              isNull(recipesTable.deletedAt),
              inArray(recipesTable.id, uniqueIds),
            ),
          );
        const ownedIds = ownedRecipes.map((r) => r.id);
        if (ownedIds.length > 0) {
          const [pantryByNorm, allIngredients] = await Promise.all([
            loadPantryIndex(userId),
            db
              .select()
              .from(recipeIngredientsTable)
              .where(
                and(
                  eq(recipeIngredientsTable.userId, userId),
                  isNull(recipeIngredientsTable.deletedAt),
                  inArray(recipeIngredientsTable.recipeId, ownedIds),
                ),
              ),
          ]);
          const ingByRecipe = new Map<string, RecipeIngredient[]>();
          for (const id of ownedIds) ingByRecipe.set(id, []);
          for (const ing of allIngredients) ingByRecipe.get(ing.recipeId)?.push(ing);
          const seen = new Set<string>();
          const skipped: string[] = [];
          for (const id of ownedIds) {
            const missing = diffIngredientsAgainstIndex(ingByRecipe.get(id) ?? [], pantryByNorm);
            for (const m of missing) {
              const norm = m.name.toLowerCase().trim();
              if (seen.has(norm)) continue;
              seen.add(norm);
              skipped.push(m.name);
            }
          }
          if (skipped.length > 0) {
            void recordPantryStaples(userId, skipped, {
              source: "explicit",
              rowSource: source,
            });
          }
        }
      } catch {
        // Learning must never break the user's request.
      }
    }
    return {
      status: "nothing_missing",
      listId: list.id,
      draftId: null,
      itemCount: 0,
      storeName: null,
      deepLinkUrl: null,
      totalAdded: 0,
      skippedStapleCount: 0,
      skippedStapleNames: [],
      results: [],
      spokenReply: "Nothing selected — no DoorDash draft created.",
    };
  }

  const ownedRecipes = await db
    .select()
    .from(recipesTable)
    .where(
      and(
        eq(recipesTable.userId, userId),
        isNull(recipesTable.deletedAt),
        inArray(recipesTable.id, uniqueIds),
      ),
    );
  const ownedIds = ownedRecipes.map((r) => r.id);
  const recipesById = new Map<string, Recipe>(ownedRecipes.map((r) => [r.id, r]));

  const [pantryByNorm, allIngredients, list, stapleSet] = await Promise.all([
    loadPantryIndex(userId),
    ownedIds.length === 0
      ? Promise.resolve([] as RecipeIngredient[])
      : db
          .select()
          .from(recipeIngredientsTable)
          .where(
            and(
              eq(recipeIngredientsTable.userId, userId),
              isNull(recipeIngredientsTable.deletedAt),
              inArray(recipeIngredientsTable.recipeId, ownedIds),
            ),
          ),
    getOrCreateDefaultList(userId),
    loadStapleNameSet(userId),
  ]);

  const ingByRecipe = new Map<string, RecipeIngredient[]>();
  for (const id of ownedIds) ingByRecipe.set(id, []);
  for (const ing of allIngredients) ingByRecipe.get(ing.recipeId)?.push(ing);

  type Plan =
    | {
        kind: "ok";
        recipeId: string;
        recipeName: string;
        missing: MissingIngredient[];
        allowedMissing: MissingIngredient[];
        toInsert: MissingIngredient[];
        skippedStaples: number;
        skippedStapleNames: string[];
      }
    | { kind: "not_found"; recipeId: string };

  const { plans, inserted, insertOwners } = await db.transaction(async (tx) => {
    const stagedRows = await tx
      .select({ name: groceryItemsTable.name, notes: groceryItemsTable.notes })
      .from(groceryItemsTable)
      .where(
        and(
          eq(groceryItemsTable.userId, userId),
          eq(groceryItemsTable.listId, list.id),
          eq(groceryItemsTable.mealGenerated, 1),
          eq(groceryItemsTable.purchased, 0),
          isNull(groceryItemsTable.deletedAt),
        ),
      );
    const stagedByRecipeName = new Map<string, Set<string>>();
    for (const row of stagedRows) {
      const m = row.notes?.match(/from recipe:\s*(.+?)\s*$/im);
      if (!m) continue;
      const key = m[1].trim().toLowerCase();
      if (!stagedByRecipeName.has(key)) stagedByRecipeName.set(key, new Set());
      stagedByRecipeName.get(key)!.add(row.name.toLowerCase().trim());
    }

    const plans: Plan[] = uniqueIds.map((id) => {
      const recipe = recipesById.get(id);
      if (!recipe) return { kind: "not_found", recipeId: id };
      const missing = diffIngredientsAgainstIndex(ingByRecipe.get(id) ?? [], pantryByNorm);
      const stagedNames = stagedByRecipeName.get(recipe.name.toLowerCase()) ?? new Set<string>();

      // Apply allow-list filter (if any) before dedupe + insert. The full
      // `missing` set is still returned so callers can show "X missing"
      // counts even when the user unchecked some of them.
      const allowedMissing =
        allow === null
          ? missing
          : missing.filter((m) => allow.has(m.name.toLowerCase().trim()));

      // Drop learned pantry staples only if we DON'T have an explicit allow-list.
      // When the user has a preview UI (allow !== null), they've already curated
      // the list, so we don't want to silently filter out more items server-side.
      // When they don't have a preview (legacy / bulk), we filter staples to avoid
      // re-ordering the same staples every week.
      let skippedStaples = 0;
      const skippedStapleNames: string[] = [];
      const toInsert = allowedMissing.filter((m) => {
        if (stagedNames.has(m.name.toLowerCase().trim())) return false;
        if (allow === null && stapleSet.has(normalizeStapleName(m.name))) {
          skippedStaples += 1;
          skippedStapleNames.push(m.name);
          return false;
        }
        return true;
      });

      return {
        kind: "ok",
        recipeId: id,
        recipeName: recipe.name,
        missing,
        allowedMissing,
        toInsert,
        skippedStaples,
        skippedStapleNames,
      };
    });

    const inserts: (typeof groceryItemsTable.$inferInsert)[] = [];
    const insertOwners: number[] = [];
    for (let idx = 0; idx < plans.length; idx++) {
      const p = plans[idx];
      if (p.kind !== "ok") continue;
      for (const m of p.toInsert) {
        inserts.push({
          userId,
          listId: list.id,
          name: m.name,
          quantity: m.quantity,
          unit: m.unit ?? null,
          notes: `from recipe: ${p.recipeName}`,
          mealGenerated: 1,
          doorDashReady: 1,
          source,
        });
        insertOwners.push(idx);
      }
    }

    let inserted: { id: string }[] = [];
    if (inserts.length > 0) {
      inserted = await tx
        .insert(groceryItemsTable)
        .values(inserts)
        .returning({ id: groceryItemsTable.id });
    }
    return { plans, inserted, insertOwners };
  });

  const itemIdsByPlanIdx = new Map<number, string[]>();
  for (let i = 0; i < inserted.length; i++) {
    const ownerIdx = insertOwners[i]!;
    if (!itemIdsByPlanIdx.has(ownerIdx)) itemIdsByPlanIdx.set(ownerIdx, []);
    itemIdsByPlanIdx.get(ownerIdx)!.push(inserted[i].id);
  }

  let totalAdded = 0;
  let totalNeeded = 0;
  let skippedStapleCount = 0;
  const skippedStapleNamesSeen = new Set<string>();
  const skippedStapleNames: string[] = [];
  const results: BulkPushToDoordashRecipeResult[] = plans.map((p, idx) => {
    if (p.kind === "not_found") {
      return {
        recipeId: p.recipeId,
        recipeName: "",
        status: "not_found",
        addedCount: 0,
        itemIds: [],
        missing: [],
      };
    }
    const itemIds = itemIdsByPlanIdx.get(idx) ?? [];
    totalAdded += itemIds.length;
    // After staple filtering `toInsert` is what actually needs ordering;
    // anything in `missing` but not `toInsert` is either already staged
    // for this recipe or a learned pantry staple, so it doesn't count
    // toward "needs to be ordered".
    totalNeeded += p.toInsert.length;
    skippedStapleCount += p.skippedStaples;
    for (const name of p.skippedStapleNames) {
      const norm = name.toLowerCase().trim();
      if (skippedStapleNamesSeen.has(norm)) continue;
      skippedStapleNamesSeen.add(norm);
      skippedStapleNames.push(name);
    }
    const status: BulkPushToDoordashRecipeResult["status"] =
      p.toInsert.length === 0 ? "nothing_missing" : "added";
    return {
      recipeId: p.recipeId,
      recipeName: p.recipeName,
      status,
      addedCount: itemIds.length,
      itemIds,
      missing: p.missing,
    };
  });

  invalidateMissingCountsCache(userId);

  // When the caller opts in (preview UI), treat anything the user explicitly
  // unchecked as a learned "pantry staple" so future previews start with it
  // pre-unchecked. Fire-and-forget — never blocks or fails the request.
  if (opts.recordSkippedAsStaples && allow !== null) {
    const skipped: string[] = [];
    const seen = new Set<string>();
    for (const p of plans) {
      if (p.kind !== "ok") continue;
      for (const m of p.missing) {
        const norm = m.name.toLowerCase().trim();
        if (allow.has(norm)) continue;
        if (seen.has(norm)) continue;
        seen.add(norm);
        skipped.push(m.name);
      }
    }
    if (skipped.length > 0) {
      void recordPantryStaples(userId, skipped, {
        source: "explicit",
        rowSource: source,
      });
    }
  }

  if (totalNeeded === 0) {
    return {
      status: "nothing_missing",
      listId: list.id,
      draftId: null,
      itemCount: 0,
      storeName: null,
      deepLinkUrl: null,
      totalAdded: 0,
      skippedStapleCount,
      skippedStapleNames,
      results,
      spokenReply: "You already have everything for this week — nothing to order.",
    };
  }

  const draft = await buildDoorDashGroceryDraft({
    userId,
    handoffMode: "deeplink",
    substitutionPolicy: "best_match",
    deliveryAddress: opts.deliveryAddress ?? null,
    storePreference: null,
    source,
    skippedStaples: skippedStapleNames,
  });

  const recipeCount = results.filter((r) => r.status === "added").length;

  return {
    status: "draft",
    listId: list.id,
    draftId: draft.draftId ?? null,
    itemCount: draft.itemCount,
    storeName: draft.storeName ?? null,
    deepLinkUrl: draft.deepLinkUrl ?? null,
    totalAdded,
    skippedStapleCount,
    skippedStapleNames,
    results,
    spokenReply:
      draft.itemCount > 0
        ? `Added ${totalNeeded} missing ingredient${totalNeeded === 1 ? "" : "s"} from ${recipeCount} recipe${recipeCount === 1 ? "" : "s"} to a DoorDash grocery draft.`
        : draft.spokenReply,
  };
}

export interface PushToDoordashResult {
  status: "draft" | "nothing_missing";
  draftId: string | null;
  itemCount: number;
  storeName: string | null;
  deepLinkUrl: string | null;
  missing: MissingIngredient[];
  /**
   * Number of missing ingredients silently dropped because they're learned
   * pantry staples. Only non-zero when the caller did not pass `onlyNames`
   * (i.e. the legacy / single-CTA flow). Surfaced in the client as a "you
   * usually have this — skipped N" hint.
   */
  skippedStapleCount: number;
  /**
   * Distinct names of the staples silently filtered out (same gating as
   * `skippedStapleCount`). Persisted on the draft and surfaced on the draft
   * detail UI so users can see exactly which "you usually have this" items
   * were removed and jump to Memory to manage them.
   */
  skippedStapleNames: string[];
  spokenReply: string;
}

/**
 * Pushes missing ingredients to a DoorDash grocery draft. Implementation: first
 * stage the missing items into the user's grocery list (so they are visible in
 * the standard grocery UI and DoorDash agent picks them up), then build the
 * DoorDash grocery draft via the existing handoff pipeline.
 */
export async function pushMissingToDoordash(
  userId: string,
  recipeId: string,
  opts: {
    deliveryAddress?: string | null;
    source?: "siri" | "web" | "mobile";
    onlyNames?: string[] | null;
    recordSkippedAsStaples?: boolean;
  } = {},
): Promise<PushToDoordashResult | null> {
  const data = await getMissingForRecipe(userId, recipeId);
  if (!data) return null;
  // Allow-list / staple filtering. Mirrors `pushMissingToGroceries`:
  //   - explicit `onlyNames` (preview UI): keep only those, optionally learn
  //     skipped ones as staples for next time.
  //   - no `onlyNames` (single-CTA / bulk pipelines today): silently filter
  //     out anything the user has previously marked as a staple so the
  //     DoorDash draft + draft notification only show genuinely-needed items.
  const source = opts.source ?? "web";
  const allow: Set<string> | null =
    opts.onlyNames && opts.onlyNames.length > 0
      ? new Set(opts.onlyNames.map((n) => n.toLowerCase().trim()))
      : opts.onlyNames && opts.onlyNames.length === 0
        ? new Set<string>()
        : null;

  let toStage: MissingIngredient[];
  let skippedStapleCount = 0;
  let skippedStapleNames: string[] = [];
  if (allow !== null) {
    toStage = data.missing.filter((m) => allow.has(m.name.toLowerCase().trim()));
    if (opts.recordSkippedAsStaples) {
      const skipped = data.missing
        .filter((m) => !allow.has(m.name.toLowerCase().trim()))
        .map((m) => m.name);
      if (skipped.length > 0) {
        void recordPantryStaples(userId, skipped, {
          source: "explicit",
          rowSource: source,
        });
      }
    }
  } else {
    const stapleSet = await loadStapleNameSet(userId);
    if (stapleSet.size === 0) {
      toStage = data.missing;
    } else {
      toStage = [];
      const seen = new Set<string>();
      for (const m of data.missing) {
        if (stapleSet.has(normalizeStapleName(m.name))) {
          const norm = m.name.toLowerCase().trim();
          if (!seen.has(norm)) {
            seen.add(norm);
            skippedStapleNames.push(m.name);
          }
        } else {
          toStage.push(m);
        }
      }
    }
    skippedStapleCount = data.missing.length - toStage.length;
  }

  if (toStage.length === 0) {
    return {
      status: "nothing_missing",
      draftId: null,
      itemCount: 0,
      storeName: null,
      deepLinkUrl: null,
      missing: data.missing,
      skippedStapleCount,
      skippedStapleNames,
      spokenReply:
        data.missing.length === 0
          ? `You already have everything for ${data.recipe.name}.`
          : `You already have everything you need for ${data.recipe.name}.`,
    };
  }

  // Stage to grocery list first; dedupe against items already added for this
  // recipe so re-invocation does not pile up duplicates in the DoorDash draft.
  const list = await getOrCreateDefaultList(userId);
  const alreadyStaged = await findAlreadyStagedNames(userId, list.id, data.recipe.name);
  for (const m of toStage) {
    if (alreadyStaged.has(m.name.toLowerCase().trim())) continue;
    await createGroceryItem(userId, {
      listId: list.id,
      name: m.name,
      quantity: m.quantity,
      unit: m.unit ?? undefined,
      mealGenerated: true,
      doorDashReady: true,
      notes: `from recipe: ${data.recipe.name}`,
    });
  }

  invalidateMissingCountsCache(userId);

  const draft = await buildDoorDashGroceryDraft({
    userId,
    handoffMode: "deeplink",
    substitutionPolicy: "best_match",
    deliveryAddress: opts.deliveryAddress ?? null,
    storePreference: null,
    source,
    skippedStaples: skippedStapleNames,
  });

  return {
    status: "draft",
    draftId: draft.draftId ?? null,
    itemCount: draft.itemCount,
    storeName: draft.storeName ?? null,
    deepLinkUrl: draft.deepLinkUrl ?? null,
    missing: data.missing,
    skippedStapleCount,
    skippedStapleNames,
    spokenReply:
      draft.itemCount > 0
        ? `Added ${toStage.length} missing ingredient${toStage.length === 1 ? "" : "s"} for ${data.recipe.name} to a DoorDash grocery draft.`
        : draft.spokenReply,
  };
}
