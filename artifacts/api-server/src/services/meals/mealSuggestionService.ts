import { openai } from "@workspace/integrations-openai-ai-server";
import {
  db,
  mealPreferencesTable,
  pantryItemsTable,
  type MealPreference,
  type Recipe,
} from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";
import { listRecipes } from "./recipeService";

export interface MealSuggestionFilters {
  /** Mention of a primary ingredient ("chicken", "rice"). */
  ingredient?: string | null;
  /** "easy for the kids" / kid-friendly flag. */
  kidFriendly?: boolean;
  /** Soft per-person budget cap in cents (used for restaurant suggestions only). */
  maxBudgetCents?: number | null;
  /** breakfast | lunch | dinner | snack — defaults to dinner. */
  mealType?: string | null;
  /** Optional context phrase from the user. */
  rawText?: string | null;
}

export interface CookSuggestion {
  /** ID of an existing recipe in this user's library, or null for an LLM-only idea. */
  recipeId: string | null;
  name: string;
  description: string;
  estimatedMinutes: number | null;
  matchedIngredients: string[];
  kidFriendly: boolean;
}

export interface RestaurantSuggestion {
  merchantName: string;
  vertical: "restaurant";
  description: string;
  estimatedPerPersonCents: number | null;
  kidFriendly: boolean;
}

export interface MealSuggestionResult {
  cook: CookSuggestion[];
  order: RestaurantSuggestion[];
  rationale: string;
}

const SYSTEM_PROMPT = `You suggest dinner ideas. Return STRICT JSON:
{
  "cook": [{ "name": string, "description": string, "estimatedMinutes": int|null,
             "matchedIngredients": [string], "kidFriendly": boolean }],
  "order": [{ "merchantName": string, "description": string,
              "estimatedPerPersonCents": int|null, "kidFriendly": boolean }],
  "rationale": string  // one short sentence
}
Rules:
- 2-3 cook ideas, 2-3 order ideas. Bias to user's prior recipes when listed.
- If ingredient filter set, every cook idea must include that ingredient.
- If kidFriendly true, every idea must be kid-friendly (mild, familiar, no spice/seafood/strong herbs).
- If maxBudgetCents set, every order idea's estimatedPerPersonCents must be <= it.
- US chains for orders unless user names a specific cuisine.
- No URLs, no emoji.`;

export async function suggestMeals(
  userId: string,
  filters: MealSuggestionFilters,
): Promise<MealSuggestionResult> {
  const [recipes, prefs, pantry] = await Promise.all([
    listRecipes(userId, { ingredient: filters.ingredient ?? undefined, limit: 25 }),
    loadPreferences(userId),
    loadPantryNames(userId),
  ]);

  const userMessage = JSON.stringify({
    rawText: filters.rawText ?? null,
    mealType: filters.mealType ?? "dinner",
    ingredient: filters.ingredient ?? null,
    kidFriendly: filters.kidFriendly === true,
    maxBudgetCents: filters.maxBudgetCents ?? null,
    knownRecipes: recipes.map((r: Recipe) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      minutes: (r.prepMinutes ?? 0) + (r.cookMinutes ?? 0) || null,
    })),
    pantryHas: pantry.slice(0, 40),
    preferences: prefs.map((p) => ({ label: p.label, value: p.value, severity: p.severity })),
  });

  let parsed: Partial<MealSuggestionResult> = {};
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 1200,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: userMessage },
      ],
      response_format: { type: "json_object" },
    });
    const raw = completion.choices[0]?.message?.content ?? "{}";
    parsed = JSON.parse(raw) as Partial<MealSuggestionResult>;
  } catch {
    parsed = {};
  }

  // Map LLM cook ideas back to existing recipe ids when names match (case-insensitive substring).
  const cookRaw = Array.isArray(parsed.cook) ? parsed.cook : [];
  const cook: CookSuggestion[] = cookRaw.slice(0, 4).map((c) => {
    const name = String(c?.name ?? "").trim();
    const lcName = name.toLowerCase();
    const match = recipes.find(
      (r) => lcName && (r.name.toLowerCase() === lcName || r.name.toLowerCase().includes(lcName)),
    );
    return {
      recipeId: match?.id ?? null,
      name: name || "Untitled",
      description: String(c?.description ?? "").slice(0, 240),
      estimatedMinutes: typeof c?.estimatedMinutes === "number" ? c.estimatedMinutes : null,
      matchedIngredients: Array.isArray(c?.matchedIngredients)
        ? c!.matchedIngredients.filter((i: unknown): i is string => typeof i === "string").slice(0, 8)
        : [],
      kidFriendly: c?.kidFriendly === true,
    };
  });

  const orderRaw = Array.isArray(parsed.order) ? parsed.order : [];
  const order: RestaurantSuggestion[] = orderRaw.slice(0, 4).map((o) => ({
    merchantName: String(o?.merchantName ?? "").trim() || "DoorDash",
    vertical: "restaurant" as const,
    description: String(o?.description ?? "").slice(0, 240),
    estimatedPerPersonCents:
      typeof o?.estimatedPerPersonCents === "number" ? o.estimatedPerPersonCents : null,
    kidFriendly: o?.kidFriendly === true,
  }));

  const rationale =
    typeof parsed.rationale === "string" && parsed.rationale.trim()
      ? parsed.rationale.trim().slice(0, 240)
      : describeFilters(filters);

  return { cook, order, rationale };
}

async function loadPreferences(userId: string): Promise<MealPreference[]> {
  return db
    .select()
    .from(mealPreferencesTable)
    .where(and(eq(mealPreferencesTable.userId, userId), isNull(mealPreferencesTable.deletedAt)));
}

async function loadPantryNames(userId: string): Promise<string[]> {
  const rows = await db
    .select({ name: pantryItemsTable.name })
    .from(pantryItemsTable)
    .where(and(eq(pantryItemsTable.userId, userId), isNull(pantryItemsTable.deletedAt)));
  return rows.map((r) => r.name);
}

function describeFilters(f: MealSuggestionFilters): string {
  const parts: string[] = [];
  if (f.ingredient) parts.push(`with ${f.ingredient}`);
  if (f.kidFriendly) parts.push("kid-friendly");
  if (f.maxBudgetCents) parts.push(`under $${(f.maxBudgetCents / 100).toFixed(0)}/person`);
  return parts.length > 0 ? `Suggestions ${parts.join(", ")}.` : "Here are some dinner ideas.";
}
