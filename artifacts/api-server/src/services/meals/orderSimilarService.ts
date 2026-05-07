/**
 * "I don't want to cook — order something similar" service.
 *
 * Given a recipe (by id) or a free-form phrase ("Italian", "the chicken stir
 * fry I made last week", "what we had Tuesday"), pick a restaurant that serves
 * a similar dish via the LLM, then build a DoorDash restaurant draft using the
 * existing single-pipeline `createRestaurantOrderDraft`. Always returns a
 * draft (never auto-checks-out) — same contract as every other DoorDash flow.
 */
import { openai } from "@workspace/integrations-openai-ai-server";
import { findRecipeByPhrase, getRecipe } from "./recipeService";
import { createRestaurantOrderDraft } from "../doordash/doordashRestaurantOrderService";

export interface OrderSimilarInput {
  recipeId?: string | null;
  recipePhrase?: string | null;
  /** Free-form context like "I don't want to cook tonight" */
  rawText?: string | null;
  deliveryAddress?: string | null;
  source?: "web" | "mobile" | "siri" | "ai";
}

export interface OrderSimilarResult {
  status: "draft" | "needs_confirmation";
  draftId?: string;
  storeName?: string | null;
  itemCount: number;
  deepLinkUrl?: string | null;
  similarTo: { recipeId?: string; recipeName?: string; theme?: string };
  spokenReply: string;
}

interface SimilarPick {
  merchantName: string;
  cuisine: string;
  items: Array<{ name: string; quantity?: number }>;
  rationale: string;
}

const SYSTEM_PROMPT = `You map a recipe (or a meal idea) to a DoorDash restaurant order that delivers a similar dish.
Return STRICT JSON: { "merchantName": string, "cuisine": string, "items": [{"name": string, "quantity"?: int}], "rationale": string }
Pick a real, well-known national chain or popular regional brand the user is most likely to find on DoorDash.
Items must be 1-4 menu items that approximate the source dish (do NOT include modifiers).
Be terse — the rationale is one sentence Siri can speak aloud.`;

async function pickSimilarMerchant(theme: string): Promise<SimilarPick | null> {
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-5.4",
      max_completion_tokens: 512,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Find a similar restaurant order for: ${theme}` },
      ],
      response_format: { type: "json_object" },
    });
    const raw = completion.choices[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw) as Partial<SimilarPick>;
    if (!parsed.merchantName || !Array.isArray(parsed.items) || parsed.items.length === 0) {
      return null;
    }
    return {
      merchantName: String(parsed.merchantName),
      cuisine: String(parsed.cuisine ?? ""),
      items: parsed.items
        .filter((i): i is { name: string; quantity?: number } => !!i && typeof i.name === "string")
        .map((i) => ({ name: i.name, quantity: typeof i.quantity === "number" ? i.quantity : 1 })),
      rationale: String(parsed.rationale ?? ""),
    };
  } catch {
    return null;
  }
}

export async function orderSimilarMeal(
  userId: string,
  input: OrderSimilarInput,
): Promise<OrderSimilarResult> {
  // Resolve a "theme" we can hand to the LLM. Order of preference:
  //  1. explicit recipeId → use the recipe's name + category
  //  2. recipePhrase that matches an existing recipe → same as above
  //  3. free phrase / rawText → pass through verbatim
  let recipeId: string | undefined;
  let recipeName: string | undefined;
  let theme: string;

  if (input.recipeId) {
    const r = await getRecipe(userId, input.recipeId);
    if (r) {
      recipeId = r.id;
      recipeName = r.name;
      theme = `${r.name}${r.category ? ` (${r.category})` : ""}`;
    } else {
      theme = input.recipePhrase ?? input.rawText ?? "dinner";
    }
  } else if (input.recipePhrase) {
    const r = await findRecipeByPhrase(userId, input.recipePhrase);
    if (r) {
      recipeId = r.id;
      recipeName = r.name;
      theme = `${r.name}${r.category ? ` (${r.category})` : ""}`;
    } else {
      theme = input.recipePhrase;
    }
  } else {
    theme = input.rawText ?? "dinner";
  }

  const pick = await pickSimilarMerchant(theme);
  if (!pick) {
    return {
      status: "needs_confirmation",
      itemCount: 0,
      similarTo: { recipeId, recipeName, theme },
      spokenReply: "I couldn't find a good match — what kind of food are you in the mood for?",
    };
  }

  const draft = await createRestaurantOrderDraft({
    userId,
    source: input.source ?? "siri",
    vertical: "restaurant",
    deliveryAddress: input.deliveryAddress ?? null,
    preParsed: {
      merchantName: pick.merchantName,
      merchantCategory: "restaurant",
      items: pick.items.map((i) => ({
        name: i.name,
        quantity: i.quantity ?? 1,
        modifiers: [],
        specialInstructions: null,
      })),
      confidence: 0.8,
    },
  });

  return {
    status: "draft",
    draftId: draft.draftId,
    storeName: draft.storeName ?? pick.merchantName,
    itemCount: draft.itemCount,
    deepLinkUrl: draft.deepLinkUrl ?? null,
    similarTo: { recipeId, recipeName, theme },
    spokenReply:
      pick.rationale ||
      `Started a DoorDash order from ${pick.merchantName} that's similar to ${recipeName ?? theme}.`,
  };
}
