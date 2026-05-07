import {
  db,
  pantryItemsTable,
  groceryItemsTable,
  recipesTable,
  recipeIngredientsTable,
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
}

export async function pushMissingToGroceries(
  userId: string,
  recipeId: string,
  source: "web" | "mobile" | "siri" | "ai" | "google" | "system" = "web",
): Promise<PushToGroceriesResult | null> {
  const data = await getMissingForRecipe(userId, recipeId);
  if (!data) return null;
  const list = await getOrCreateDefaultList(userId);
  if (data.missing.length === 0) {
    return { status: "nothing_missing", listId: list.id, addedCount: 0, itemIds: [], missing: [] };
  }
  const alreadyStaged = await findAlreadyStagedNames(userId, list.id, data.recipe.name);
  const itemIds: string[] = [];
  for (const m of data.missing) {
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
  };
}

export interface PushToDoordashResult {
  status: "draft" | "nothing_missing";
  draftId: string | null;
  itemCount: number;
  storeName: string | null;
  deepLinkUrl: string | null;
  missing: MissingIngredient[];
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
  opts: { deliveryAddress?: string | null; source?: "siri" | "web" | "mobile" } = {},
): Promise<PushToDoordashResult | null> {
  const data = await getMissingForRecipe(userId, recipeId);
  if (!data) return null;
  if (data.missing.length === 0) {
    return {
      status: "nothing_missing",
      draftId: null,
      itemCount: 0,
      storeName: null,
      deepLinkUrl: null,
      missing: [],
      spokenReply: `You already have everything for ${data.recipe.name}.`,
    };
  }

  // Stage to grocery list first; dedupe against items already added for this
  // recipe so re-invocation does not pile up duplicates in the DoorDash draft.
  const list = await getOrCreateDefaultList(userId);
  const alreadyStaged = await findAlreadyStagedNames(userId, list.id, data.recipe.name);
  for (const m of data.missing) {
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
    source: opts.source ?? "web",
  });

  return {
    status: "draft",
    draftId: draft.draftId ?? null,
    itemCount: draft.itemCount,
    storeName: draft.storeName ?? null,
    deepLinkUrl: draft.deepLinkUrl ?? null,
    missing: data.missing,
    spokenReply:
      draft.itemCount > 0
        ? `Added ${data.missing.length} missing ingredient${data.missing.length === 1 ? "" : "s"} for ${data.recipe.name} to a DoorDash grocery draft.`
        : draft.spokenReply,
  };
}
