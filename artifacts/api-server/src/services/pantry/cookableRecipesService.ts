/**
 * "What can I make with what I have?" service.
 *
 * Iterates the user's recipe library, runs each through the existing
 * pantry-diff (so behavior matches `missingIngredientsService`), and ranks
 * recipes by how few ingredients are missing. Returns:
 *   - cookableNow:    recipes with 0 missing ingredients
 *   - almostCookable: recipes missing <= MAX_ALMOST_MISSING ingredients
 *   - others:         remaining recipes (best-effort, capped)
 *
 * This is the engine behind "Siri, what can I make with what I have" and the
 * scanner's "cook this" follow-up offer.
 */
import { listRecipes } from "../meals/recipeService";
import {
  diffIngredientsAgainstIndex,
  loadPantryIndex,
  type MissingIngredient,
} from "../meals/missingIngredientsService";
import {
  db,
  recipeIngredientsTable,
  type Recipe,
  type RecipeIngredient,
} from "@workspace/db";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";

export const MAX_ALMOST_MISSING = 3;

export interface CookableRecipeRanked {
  recipeId: string;
  name: string;
  category: string | null;
  totalIngredients: number;
  missingCount: number;
  missing: MissingIngredient[];
}

export interface CookableSummary {
  cookableNow: CookableRecipeRanked[];
  almostCookable: CookableRecipeRanked[];
  others: CookableRecipeRanked[];
  totalScanned: number;
}

export async function findCookableRecipes(
  userId: string,
  opts: { ingredient?: string | null; limit?: number } = {},
): Promise<CookableSummary> {
  // 100-recipe cap is a defense-in-depth limit so this stays bounded even if
  // a user accumulates a huge recipe library.
  const limit = Math.max(1, Math.min(100, opts.limit ?? 50));
  const recipes: Pick<Recipe, "id" | "name" | "category">[] = await listRecipes(userId, {
    ingredient: opts.ingredient ?? undefined,
    limit,
  });

  // Two queries total (was N+1 — one per recipe — before this refactor):
  //   1) pantry index (one query)
  //   2) all ingredients for the recipe set (one query, grouped in memory)
  const recipeIds = recipes.map((r) => r.id);
  const [pantryIndex, ingredientRows] = await Promise.all([
    loadPantryIndex(userId),
    recipeIds.length === 0
      ? Promise.resolve([] as RecipeIngredient[])
      : db
          .select()
          .from(recipeIngredientsTable)
          .where(
            and(
              eq(recipeIngredientsTable.userId, userId),
              inArray(recipeIngredientsTable.recipeId, recipeIds),
              isNull(recipeIngredientsTable.deletedAt),
            ),
          )
          .orderBy(asc(recipeIngredientsTable.name)),
  ]);

  const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const ing of ingredientRows) {
    const list = ingredientsByRecipe.get(ing.recipeId);
    if (list) list.push(ing);
    else ingredientsByRecipe.set(ing.recipeId, [ing]);
  }

  const ranked: CookableRecipeRanked[] = [];
  for (const r of recipes) {
    const ingredients = ingredientsByRecipe.get(r.id) ?? [];
    const missing = diffIngredientsAgainstIndex(ingredients, pantryIndex);
    ranked.push({
      recipeId: r.id,
      name: r.name,
      category: r.category ?? null,
      totalIngredients: ingredients.length,
      missingCount: missing.length,
      missing,
    });
  }

  ranked.sort((a, b) => a.missingCount - b.missingCount || a.name.localeCompare(b.name));

  return {
    cookableNow: ranked.filter((r) => r.missingCount === 0),
    almostCookable: ranked.filter(
      (r) => r.missingCount > 0 && r.missingCount <= MAX_ALMOST_MISSING,
    ),
    others: ranked.filter((r) => r.missingCount > MAX_ALMOST_MISSING),
    totalScanned: ranked.length,
  };
}
