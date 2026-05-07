import { openai } from "@workspace/integrations-openai-ai-server";

export type DoorDashVertical =
  | "restaurant"
  | "grocery"
  | "convenience"
  | "retail"
  | "pharmacy"
  | "household"
  | "unknown";

export interface ParsedOrderModifier {
  name: string;
  quantity: number;
}

export interface ParsedOrderItem {
  name: string;
  quantity: number;
  modifiers: ParsedOrderModifier[];
  specialInstructions?: string | null;
}

export interface ParsedOrder {
  merchantName: string | null;
  merchantCategory: DoorDashVertical | null;
  items: ParsedOrderItem[];
  deliveryAddress: string | null;
  deliveryTime: string | null;
  substitutionPolicy: string | null;
  budgetCents: number | null;
  notes: string | null;
  confidence: number;
}

const SYSTEM = `You parse natural-language DoorDash orders into STRICT JSON.
Schema:
{
  "merchantName": string|null,
  "merchantCategory": "restaurant"|"grocery"|"convenience"|"retail"|"pharmacy"|"household"|"unknown",
  "items": [{
    "name": string,
    "quantity": number,
    "modifiers": [{ "name": string, "quantity": number }],
    "specialInstructions"?: string
  }],
  "deliveryAddress": string|null,
  "deliveryTime": string|null,
  "substitutionPolicy": "best_match"|"specific_only"|"no_substitutions"|"contact_me"|null,
  "budgetCents": integer|null,
  "notes": string|null,
  "confidence": 0..1
}

Rules:
- Normalize merchant aliases: "Canes" -> "Raising Cane's", "McDs" -> "McDonald's", "Chick-fil-A" stays.
- Modifiers are sub-items of an item: "with 2 toasts" -> modifier {name:"toast", quantity:2}; "extra toast" -> {name:"extra toast", quantity:1}.
- Item-level numeric ("3 piece chicken pack") stays in the item name; only "with X / extra Y / hold Z" become modifiers.
- Capture the ENTIRE delivery address as a single string (e.g. "8792 West Fairway Dr Baton Rouge LA 70809").
- Pharmacy verticals: Walgreens, CVS, Rite Aid → "pharmacy".
- Convenience: 7-Eleven, Wawa → "convenience".
- Retail: Best Buy, PetSmart → "retail".
- "household" for Target/Walmart-style household orders.
- For pure grocery list phrases without a merchant, set merchantName=null and category="grocery".

Examples:
- "order Canes 3 finger combo with 2 extra toasts" =>
  merchant "Raising Cane's", category "restaurant",
  items [{name:"3 Finger Combo", quantity:1, modifiers:[{name:"extra toast", quantity:2}]}]
- "order Canes 3 piece chicken pack with 2 toasts and deliver to 8792 West Fairway Dr Baton Rouge LA 70809" =>
  merchant "Raising Cane's", category "restaurant",
  items [{name:"3 Piece Chicken Pack", quantity:1, modifiers:[{name:"toast", quantity:2}]}],
  deliveryAddress "8792 West Fairway Dr Baton Rouge LA 70809"
- "order Tylenol and paper towels from DoorDash" =>
  merchant null, category "household",
  items [{name:"Tylenol", quantity:1, modifiers:[]}, {name:"paper towels", quantity:1, modifiers:[]}]
`;

export async function parseOrder(text: string): Promise<ParsedOrder> {
  const completion = await openai.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 1500,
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
        modifiers: Array.isArray(it?.modifiers)
          ? it.modifiers.map((m): ParsedOrderModifier => {
              if (typeof m === "string") return { name: m, quantity: 1 };
              const obj = m as Partial<ParsedOrderModifier>;
              return {
                name: String(obj?.name ?? "").trim(),
                quantity: typeof obj?.quantity === "number" && obj.quantity > 0 ? obj.quantity : 1,
              };
            }).filter((m) => m.name.length > 0)
          : [],
        specialInstructions: it?.specialInstructions ? String(it.specialInstructions) : null,
      })).filter((it) => it.name.length > 0)
    : [];

  const allowedVerticals: DoorDashVertical[] = [
    "restaurant", "grocery", "convenience", "retail", "pharmacy", "household", "unknown",
  ];
  const cat = (typeof p.merchantCategory === "string" && allowedVerticals.includes(p.merchantCategory as DoorDashVertical)
    ? (p.merchantCategory as DoorDashVertical)
    : null);

  return {
    merchantName: p.merchantName ? String(p.merchantName).trim() : null,
    merchantCategory: cat,
    items,
    deliveryAddress: p.deliveryAddress ? String(p.deliveryAddress).trim() : null,
    deliveryTime: p.deliveryTime ?? null,
    substitutionPolicy: p.substitutionPolicy ?? null,
    budgetCents: typeof p.budgetCents === "number" ? p.budgetCents : null,
    notes: p.notes ?? null,
    confidence: typeof p.confidence === "number" ? p.confidence : 0.6,
  };
}
