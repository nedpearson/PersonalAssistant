import {
  db,
  recipesTable,
  recipeIngredientsTable,
  type Recipe,
  type RecipeIngredient,
} from "@workspace/db";
import { and, asc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { invalidateMissingCountsCache } from "./missingCountsCache";

export interface CreateRecipeInput {
  name: string;
  description?: string | null;
  instructions?: string | null;
  servings?: number;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  category?: string | null;
  sourceUrl?: string | null;
  ingredients?: Array<{ name: string; quantity?: number; unit?: string | null; notes?: string | null }>;
}

export type RecipeWithIngredients = Recipe & { ingredients: RecipeIngredient[] };

export async function createRecipe(
  userId: string,
  input: CreateRecipeInput,
  source: "web" | "mobile" | "siri" | "ai" | "google" | "system" = "web",
): Promise<RecipeWithIngredients> {
  const [recipe] = await db
    .insert(recipesTable)
    .values({
      userId,
      name: input.name,
      description: input.description ?? null,
      instructions: input.instructions ?? null,
      servings: input.servings ?? 1,
      prepMinutes: input.prepMinutes ?? null,
      cookMinutes: input.cookMinutes ?? null,
      category: input.category ?? null,
      sourceUrl: input.sourceUrl ?? null,
      source,
    })
    .returning();

  const ingredients =
    input.ingredients && input.ingredients.length > 0
      ? await db
          .insert(recipeIngredientsTable)
          .values(
            input.ingredients.map((ing) => ({
              userId,
              recipeId: recipe.id,
              name: ing.name,
              quantity: ing.quantity ?? 1,
              unit: ing.unit ?? null,
              notes: ing.notes ?? null,
              source,
            })),
          )
          .returning()
      : [];

  invalidateMissingCountsCache(userId);
  return { ...recipe, ingredients };
}

export async function listRecipes(
  userId: string,
  opts: { category?: string; ingredient?: string; limit?: number } = {},
): Promise<Recipe[]> {
  const conds = [eq(recipesTable.userId, userId), isNull(recipesTable.deletedAt)];
  if (opts.category) conds.push(eq(recipesTable.category, opts.category));

  if (opts.ingredient) {
    // Find recipes that contain a matching ingredient by name (case-insensitive).
    const matchingRecipeIds = await db
      .selectDistinct({ recipeId: recipeIngredientsTable.recipeId })
      .from(recipeIngredientsTable)
      .where(
        and(
          eq(recipeIngredientsTable.userId, userId),
          isNull(recipeIngredientsTable.deletedAt),
          ilike(recipeIngredientsTable.name, `%${opts.ingredient}%`),
        ),
      );
    const ids = matchingRecipeIds.map((r) => r.recipeId);
    if (ids.length === 0) return [];
    conds.push(inArray(recipesTable.id, ids));
  }

  return db
    .select()
    .from(recipesTable)
    .where(and(...conds))
    .orderBy(asc(recipesTable.name))
    .limit(opts.limit ?? 50);
}

export async function getRecipe(userId: string, recipeId: string): Promise<RecipeWithIngredients | null> {
  const [recipe] = await db
    .select()
    .from(recipesTable)
    .where(and(eq(recipesTable.id, recipeId), eq(recipesTable.userId, userId), isNull(recipesTable.deletedAt)))
    .limit(1);
  if (!recipe) return null;
  const ingredients = await db
    .select()
    .from(recipeIngredientsTable)
    .where(
      and(
        eq(recipeIngredientsTable.recipeId, recipeId),
        eq(recipeIngredientsTable.userId, userId),
        isNull(recipeIngredientsTable.deletedAt),
      ),
    )
    .orderBy(asc(recipeIngredientsTable.name));
  return { ...recipe, ingredients };
}

export async function deleteRecipe(userId: string, recipeId: string): Promise<boolean> {
  const [row] = await db
    .update(recipesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(recipesTable.id, recipeId), eq(recipesTable.userId, userId), isNull(recipesTable.deletedAt)))
    .returning({ id: recipesTable.id });
  if (row) invalidateMissingCountsCache(userId);
  return !!row;
}

/**
 * Best-effort name match: finds a recipe whose name contains the search phrase
 * or that has an ingredient containing it. Returns the most-recent match.
 */
export async function findRecipeByPhrase(
  userId: string,
  phrase: string,
): Promise<RecipeWithIngredients | null> {
  const normalized = phrase.trim();
  if (!normalized) return null;
  const [byName] = await db
    .select()
    .from(recipesTable)
    .where(
      and(
        eq(recipesTable.userId, userId),
        isNull(recipesTable.deletedAt),
        or(
          ilike(recipesTable.name, `%${normalized}%`),
          ilike(recipesTable.description, `%${normalized}%`),
        ),
      ),
    )
    .orderBy(sql`${recipesTable.updatedAt} DESC`)
    .limit(1);
  if (byName) return getRecipe(userId, byName.id);
  return null;
}
