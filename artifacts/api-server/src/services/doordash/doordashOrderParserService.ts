import { openai } from "@workspace/integrations-openai-ai-server";

export interface ParsedOrderItem {
  name: string;
  quantity: number;
  modifiers: string[];
  specialInstructions?: string | null;
}

export interface ParsedOrder {
  merchantName: string | null;
  merchantCategory: "restaurant" | "grocery" | "convenience" | "retail" | "unknown" | null;
  items: ParsedOrderItem[];
  deliveryAddress: string | null;
  deliveryTime: string | null;
  substitutionPolicy: string | null;
  budgetCents: number | null;
  notes: string | null;
  confidence: number;
}

const SYSTEM = `You parse natural-language DoorDash orders into structured JSON.
Return STRICT JSON matching:
{
  "merchantName": string|null,
  "merchantCategory": "restaurant"|"grocery"|"convenience"|"retail"|"unknown",
  "items": [{ "name": string, "quantity": number, "modifiers": [string], "specialInstructions"?: string }],
  "deliveryAddress": string|null,
  "deliveryTime": string|null,
  "substitutionPolicy": string|null,
  "budgetCents": integer|null,
  "notes": string|null,
  "confidence": 0..1
}
Examples:
- "order Canes 3 finger combo with 2 extra toasts" => merchant "Raising Cane's", category "restaurant", items [{name:"3 Finger Combo", quantity:1, modifiers:["2 extra toasts"]}]
- "order groceries from DoorDash" => merchant null, category "grocery", items []
Normalize merchant aliases ("Canes" -> "Raising Cane's", "McDs" -> "McDonald's").`;

export async function parseOrder(text: string): Promise<ParsedOrder> {
  const completion = await openai.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 1024,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: text },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let p: Partial<ParsedOrder> = {};
  try {
    p = JSON.parse(raw);
  } catch {
    /* fall through */
  }

  const items = Array.isArray(p.items)
    ? p.items.map((it) => ({
        name: String(it?.name ?? "").trim(),
        quantity: typeof it?.quantity === "number" && it.quantity > 0 ? it.quantity : 1,
        modifiers: Array.isArray(it?.modifiers) ? it.modifiers.map(String) : [],
        specialInstructions: it?.specialInstructions ? String(it.specialInstructions) : null,
      }))
    : [];

  return {
    merchantName: p.merchantName ?? null,
    merchantCategory: (p.merchantCategory as ParsedOrder["merchantCategory"]) ?? null,
    items,
    deliveryAddress: p.deliveryAddress ?? null,
    deliveryTime: p.deliveryTime ?? null,
    substitutionPolicy: p.substitutionPolicy ?? null,
    budgetCents: typeof p.budgetCents === "number" ? p.budgetCents : null,
    notes: p.notes ?? null,
    confidence: typeof p.confidence === "number" ? p.confidence : 0.6,
  };
}
