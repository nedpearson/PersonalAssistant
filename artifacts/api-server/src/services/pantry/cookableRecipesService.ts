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
import { listRecipes, getRecipe } from "../meals/recipeService";
import {
  diffIngredientsAgainstIndex,
  loadPantryIndex,
  type MissingIngredient,
} from "../meals/missingIngredientsService";
import type { Recipe } from "@workspace/db";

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
  const limit = Math.max(1, Math.min(100, opts.limit ?? 50));
  const recipes: Pick<Recipe, "id" | "name" | "category">[] = await listRecipes(userId, {
    ingredient: opts.ingredient ?? undefined,
    limit,
  });

  // Load pantry once and reuse across every recipe diff (was N+1 in Phase 15
  // first pass — fixed per architect review).
  const pantryIndex = await loadPantryIndex(userId);

  const ranked: CookableRecipeRanked[] = [];
  for (const r of recipes) {
    const full = await getRecipe(userId, r.id);
    if (!full) continue;
    const missing = diffIngredientsAgainstIndex(full.ingredients, pantryIndex);
    ranked.push({
      recipeId: r.id,
      name: r.name,
      category: r.category ?? null,
      totalIngredients: full.ingredients.length,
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
