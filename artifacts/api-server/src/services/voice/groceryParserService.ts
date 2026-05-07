/**
 * Grocery Parser — turns a free-form phrase like "we need milk and eggs",
 * "we're out of paper towels", or "add 2 lbs of carrots" into a structured
 * list of grocery items via the OpenAI integration. The classifier is
 * intentionally separate from the Siri Master Router so it can also be
 * called by REST endpoints (e.g. POST /grocery/parse) and by direct
 * grocery voice intents.
 */
import { openai } from "@workspace/integrations-openai-ai-server";

export type GroceryParseMode = "add" | "out_of" | "remove";

export interface ParsedGroceryItem {
  name: string;
  quantity: number;
  unit?: string | null;
  category?: string | null;
  confidence: number;
}

export interface ParsedGroceryPhrase {
  mode: GroceryParseMode;
  items: ParsedGroceryItem[];
  confidence: number;
}

const ALLOWED_CATEGORIES = [
  "Produce",
  "Dairy",
  "Meat",
  "Seafood",
  "Bakery",
  "Frozen",
  "Pantry",
  "Beverages",
  "Snacks",
  "Household",
  "Personal Care",
  "Baby",
  "Pet",
  "Other",
];

const SYSTEM_PROMPT = `You convert a spoken grocery phrase into structured items.

Return STRICT JSON with this shape:
{
  "mode": "add" | "out_of" | "remove",
  "items": [
    { "name": string, "quantity": number, "unit"?: string,
      "category"?: one of [${ALLOWED_CATEGORIES.map((c) => `"${c}"`).join(", ")}],
      "confidence": 0..1 }
  ],
  "confidence": 0..1
}

Rules:
- Singular product names ("milk", "eggs", "paper towels", "carrots").
- Default quantity = 1 if not specified.
- "we need X", "add X", "buy X", "get X" → mode "add".
- "we're out of X", "I'm out of X", "ran out of X" → mode "out_of" (still add to list).
- "remove X", "delete X" → mode "remove".
- Split on "and"/","; multi-item phrases produce multiple items.
- Infer category from common knowledge. If unsure, "Other".
- confidence per-item = your certainty the item is real food/household goods, 0..1.
- If no grocery items found, return { "mode": "add", "items": [], "confidence": 0 }.`;

export async function parseGroceryPhrase(text: string): Promise<ParsedGroceryPhrase> {
  const trimmed = text.trim();
  if (!trimmed) return { mode: "add", items: [], confidence: 0 };

  const completion = await openai.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 1024,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: trimmed },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: Partial<ParsedGroceryPhrase> = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  const mode: GroceryParseMode =
    parsed.mode === "out_of" || parsed.mode === "remove" ? parsed.mode : "add";

  const items: ParsedGroceryItem[] = Array.isArray(parsed.items)
    ? parsed.items
        .filter((it) => it && typeof it === "object" && typeof it.name === "string" && it.name.trim())
        .map((it) => ({
          name: it.name.trim(),
          quantity:
            typeof it.quantity === "number" && Number.isFinite(it.quantity) && it.quantity > 0
              ? it.quantity
              : 1,
          unit: typeof it.unit === "string" && it.unit.trim() ? it.unit.trim() : null,
          category:
            typeof it.category === "string" && ALLOWED_CATEGORIES.includes(it.category)
              ? it.category
              : null,
          confidence:
            typeof it.confidence === "number" && it.confidence >= 0 && it.confidence <= 1
              ? it.confidence
              : 0.5,
        }))
    : [];

  const confidence =
    typeof parsed.confidence === "number" && parsed.confidence >= 0 && parsed.confidence <= 1
      ? parsed.confidence
      : items.length
        ? items.reduce((s, i) => s + i.confidence, 0) / items.length
        : 0;

  return { mode, items, confidence };
}
