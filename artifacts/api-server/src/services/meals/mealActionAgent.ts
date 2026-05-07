import { suggestMeals, type MealSuggestionFilters, type MealSuggestionResult } from "./mealSuggestionService";

export type MealDecisionMode = "cook" | "order" | "ambiguous";

const COOK_KEYWORDS = ["cook", "make", "recipe", "prepare", "homemade", "from scratch", "what can i make"];
const ORDER_KEYWORDS = [
  "order",
  "doordash",
  "deliver",
  "delivered",
  "delivery",
  "takeout",
  "take out",
  "pickup",
  "drive thru",
  "drive-thru",
];
// Well-known restaurant brand names we should always treat as an explicit
// order signal even when no order verb is present.
const RESTAURANT_BRANDS = [
  "canes",
  "cane's",
  "raising canes",
  "raising cane's",
  "chick fil a",
  "chick-fil-a",
  "chickfila",
  "mcdonalds",
  "mcdonald's",
  "popeyes",
  "burger king",
  "wendys",
  "wendy's",
  "taco bell",
  "chipotle",
  "panera",
  "subway",
  "kfc",
  "pizza hut",
  "dominos",
  "domino's",
  "starbucks",
];

export function classifyMealRequest(rawText: string): MealDecisionMode {
  const t = rawText.toLowerCase();
  const isOrder = ORDER_KEYWORDS.some((k) => t.includes(k)) || RESTAURANT_BRANDS.some((b) => t.includes(b));
  const isCook = COOK_KEYWORDS.some((k) => t.includes(k));
  if (isOrder && !isCook) return "order";
  if (isCook && !isOrder) return "cook";
  if (isOrder && isCook) return "ambiguous";
  return "ambiguous";
}

export interface MealAgentResult {
  mode: MealDecisionMode;
  filters: MealSuggestionFilters;
  suggestions: MealSuggestionResult;
  /** Three-way fork the UI/voice can present when the user has not committed. */
  options: Array<{ id: "cook" | "order" | "grocery"; label: string; spokenHint: string }>;
  spokenReply: string;
}

export async function runMealAgent(
  userId: string,
  rawText: string,
  filters: MealSuggestionFilters = {},
): Promise<MealAgentResult> {
  const mode = classifyMealRequest(rawText);
  const suggestions = await suggestMeals(userId, { ...filters, rawText });

  const cookExample = suggestions.cook[0]?.name ?? "a quick recipe";
  const orderExample = suggestions.order[0]?.merchantName ?? "DoorDash";

  const options = [
    { id: "cook" as const, label: "Cook at home", spokenHint: `Try ${cookExample} at home.` },
    { id: "order" as const, label: "Order DoorDash", spokenHint: `Order from ${orderExample}.` },
    {
      id: "grocery" as const,
      label: "Add ingredients to grocery list",
      spokenHint: `Add ingredients for ${cookExample} to your grocery list.`,
    },
  ];

  let spokenReply: string;
  if (mode === "cook") {
    spokenReply = suggestions.cook.length
      ? `For dinner you could ${suggestions.cook
          .slice(0, 2)
          .map((c) => `make ${c.name}`)
          .join(" or ")}. Want me to add the missing ingredients to your grocery list?`
      : "I couldn't think of a recipe for that. Want to order instead?";
  } else if (mode === "order") {
    spokenReply = suggestions.order.length
      ? `For DoorDash I'd suggest ${suggestions.order
          .slice(0, 2)
          .map((o) => o.merchantName)
          .join(" or ")}. Open the app to confirm.`
      : "I couldn't pick a restaurant. Want to cook instead?";
  } else {
    spokenReply = `${suggestions.rationale} You could cook ${cookExample}, order from ${orderExample}, or add ingredients to your grocery list — which one?`;
  }

  return { mode, filters: { ...filters, rawText }, suggestions, options, spokenReply };
}
