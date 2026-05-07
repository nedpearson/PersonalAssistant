/**
 * Grocery Agent — orchestrates the natural-language → grocery list flow.
 *
 *   parse phrase → infer category → dedupe against pending items in the
 *   default list → auto-create high-confidence items → return a summary.
 *
 * Auto-creation only happens when item.confidence >= AUTO_CREATE_THRESHOLD.
 * Items below the threshold are returned as `needsConfirmation` so the UI
 * (web modal / mobile sheet / AI Inbox) can surface them.
 */
import { db, groceryItemsTable, groceryCategoriesTable } from "@workspace/db";
import { and, eq, isNull } from "drizzle-orm";
import * as grocery from "../groceryService";
import { parseGroceryPhrase, type ParsedGroceryItem, type ParsedGroceryPhrase } from "./groceryParserService";

export const AUTO_CREATE_THRESHOLD = 0.7;

export interface GroceryAgentItemResult {
  name: string;
  quantity: number;
  unit?: string | null;
  category?: string | null;
  confidence: number;
  action: "created" | "merged" | "skipped" | "removed" | "needs_confirmation" | "duplicate";
  groceryItemId?: string;
}

export interface GroceryAgentResult {
  listId: string;
  mode: ParsedGroceryPhrase["mode"];
  items: GroceryAgentItemResult[];
  createdCount: number;
  mergedCount: number;
  needsConfirmation: GroceryAgentItemResult[];
  spokenSummary: string;
}

function norm(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase();
}

/**
 * Resolve a category name (e.g. "Produce") to the user's category id, creating
 * it lazily if missing — keeps the 14 seeded categories aligned with parser.
 */
async function resolveCategoryId(
  userId: string,
  categoryName: string | null | undefined,
): Promise<string | null> {
  if (!categoryName) return null;
  const trimmed = categoryName.trim();
  if (!trimmed) return null;
  const [existing] = await db
    .select()
    .from(groceryCategoriesTable)
    .where(
      and(
        eq(groceryCategoriesTable.userId, userId),
        eq(groceryCategoriesTable.name, trimmed),
        isNull(groceryCategoriesTable.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing.id;
  const [created] = await db
    .insert(groceryCategoriesTable)
    .values({ userId, name: trimmed })
    .returning();
  return created?.id ?? null;
}

export async function runGroceryAgent(
  userId: string,
  text: string,
  preParsed?: ParsedGroceryPhrase,
): Promise<GroceryAgentResult> {
  const parsed = preParsed ?? (await parseGroceryPhrase(text));
  const list = await grocery.getOrCreateDefaultList(userId);

  // Pull existing pending items in the default list to dedupe against.
  const pending = await db
    .select()
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.listId, list.id),
        eq(groceryItemsTable.purchased, 0),
        isNull(groceryItemsTable.deletedAt),
      ),
    );
  const pendingByKey = new Map<string, (typeof pending)[number]>();
  for (const p of pending) {
    pendingByKey.set(`${norm(p.name)}::${norm(p.unit)}`, p);
  }

  const results: GroceryAgentItemResult[] = [];

  // ----- Removal mode -------------------------------------------------------
  if (parsed.mode === "remove") {
    for (const it of parsed.items) {
      const key = `${norm(it.name)}::${norm(it.unit)}`;
      const match = pendingByKey.get(key);
      if (!match) {
        results.push({ ...itemEcho(it), action: "skipped" });
        continue;
      }
      await grocery.deleteGroceryItem(userId, match.id);
      results.push({ ...itemEcho(it), action: "removed", groceryItemId: match.id });
    }
    return summarize(list.id, parsed.mode, results);
  }

  // ----- Add / Out-of mode (both add to the list) ---------------------------
  // Pre-resolve all categories in one pass so we don't repeat work for dupes.
  const categoryCache = new Map<string, string | null>();
  for (const it of parsed.items) {
    if (it.category && !categoryCache.has(it.category)) {
      categoryCache.set(it.category, await resolveCategoryId(userId, it.category));
    }
  }

  // Mark already-merged keys to handle duplicates within the same phrase.
  const phraseSeen = new Set<string>();

  for (const it of parsed.items) {
    const key = `${norm(it.name)}::${norm(it.unit)}`;

    if (phraseSeen.has(key)) {
      results.push({ ...itemEcho(it), action: "duplicate" });
      continue;
    }
    phraseSeen.add(key);

    if (it.confidence < AUTO_CREATE_THRESHOLD) {
      results.push({ ...itemEcho(it), action: "needs_confirmation" });
      continue;
    }

    const existing = pendingByKey.get(key);
    if (existing) {
      const newQty = (existing.quantity ?? 1) + (it.quantity ?? 1);
      const updated = await grocery.updateGroceryItem(userId, existing.id, { quantity: newQty });
      results.push({ ...itemEcho(it), action: "merged", groceryItemId: updated?.id ?? existing.id });
      continue;
    }

    const created = await grocery.createGroceryItem(userId, {
      listId: list.id,
      name: it.name,
      quantity: it.quantity,
      unit: it.unit ?? undefined,
      categoryId: it.category ? categoryCache.get(it.category) ?? null : null,
    });
    pendingByKey.set(key, created as unknown as (typeof pending)[number]);
    results.push({ ...itemEcho(it), action: "created", groceryItemId: created.id });
  }

  return summarize(list.id, parsed.mode, results);
}

function itemEcho(it: ParsedGroceryItem): Omit<GroceryAgentItemResult, "action"> {
  return {
    name: it.name,
    quantity: it.quantity,
    unit: it.unit ?? null,
    category: it.category ?? null,
    confidence: it.confidence,
  };
}

function summarize(
  listId: string,
  mode: ParsedGroceryPhrase["mode"],
  results: GroceryAgentItemResult[],
): GroceryAgentResult {
  const createdCount = results.filter((r) => r.action === "created").length;
  const mergedCount = results.filter((r) => r.action === "merged").length;
  const removedCount = results.filter((r) => r.action === "removed").length;
  const needsConfirmation = results.filter((r) => r.action === "needs_confirmation");

  let spokenSummary: string;
  if (mode === "remove") {
    spokenSummary =
      removedCount === 0
        ? "I couldn't find that on your list."
        : removedCount === 1
          ? `Removed ${results.find((r) => r.action === "removed")?.name ?? "it"} from your list.`
          : `Removed ${removedCount} items from your list.`;
  } else if (createdCount + mergedCount === 0) {
    spokenSummary = needsConfirmation.length
      ? `I wasn't sure about ${needsConfirmation.map((r) => r.name).join(", ")}. Want me to add them?`
      : "I didn't catch any grocery items.";
  } else {
    const names = results
      .filter((r) => r.action === "created" || r.action === "merged")
      .map((r) => r.name);
    spokenSummary =
      names.length === 1
        ? `Added ${names[0]} to your grocery list.`
        : `Added ${names.length} items to your grocery list: ${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""}.`;
  }

  return { listId, mode, items: results, createdCount, mergedCount, needsConfirmation, spokenSummary };
}
