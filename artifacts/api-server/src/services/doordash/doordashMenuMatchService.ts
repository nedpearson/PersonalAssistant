/**
 * Menu match — given a free-form item name and (optional) merchant id,
 * try to find a matching SKU/menu item from the user's cached menu and
 * historical match table. We never call DoorDash directly; this is a
 * best-effort cache lookup. Items below MIN_CONFIDENCE are returned as
 * unmatched so the UI/handoff payload can flag them clearly.
 */
import { db } from "@workspace/db";
import {
  doordashItemMatchesTable,
  doordashMenuItemsTable,
} from "@workspace/db/schema";
import { and, eq, isNull } from "drizzle-orm";

export const MIN_MATCH_CONFIDENCE = 0.6;

export interface MatchResult {
  matched: boolean;
  matchedSku: string | null;
  matchedName: string | null;
  confidence: number;
  source: "menu_cache" | "match_cache" | "none";
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  if (a.includes(b) || b.includes(a)) return 0.85;
  // Token overlap
  const aTokens = new Set(a.split(" "));
  const bTokens = new Set(b.split(" "));
  let overlap = 0;
  for (const t of aTokens) if (bTokens.has(t)) overlap++;
  const denom = Math.max(aTokens.size, bTokens.size);
  return denom > 0 ? overlap / denom : 0;
}

export async function matchItem(
  userId: string,
  itemName: string,
  opts: { merchantId?: string | null; storeId?: string | null } = {},
): Promise<MatchResult> {
  const norm = normalize(itemName);
  if (!norm) return { matched: false, matchedSku: null, matchedName: null, confidence: 0, source: "none" };

  // 1) Check menu cache first if we know the merchant.
  if (opts.merchantId) {
    const menu = await db
      .select()
      .from(doordashMenuItemsTable)
      .where(
        and(
          eq(doordashMenuItemsTable.userId, userId),
          eq(doordashMenuItemsTable.merchantId, opts.merchantId),
          isNull(doordashMenuItemsTable.deletedAt),
        ),
      );
    let best: { sku: string | null; name: string; conf: number } | null = null;
    for (const mi of menu) {
      const conf = similarity(norm, normalize(mi.normalizedName ?? mi.name));
      if (!best || conf > best.conf) best = { sku: mi.sku, name: mi.name, conf };
    }
    if (best && best.conf >= MIN_MATCH_CONFIDENCE) {
      return {
        matched: true,
        matchedSku: best.sku,
        matchedName: best.name,
        confidence: best.conf,
        source: "menu_cache",
      };
    }
  }

  // 2) Fall back to historical match cache (per user).
  const matches = await db
    .select()
    .from(doordashItemMatchesTable)
    .where(
      and(
        eq(doordashItemMatchesTable.userId, userId),
        isNull(doordashItemMatchesTable.deletedAt),
      ),
    );
  let best: { sku: string; name: string | null; conf: number } | null = null;
  for (const m of matches) {
    if (opts.storeId && m.storeId && m.storeId !== opts.storeId) continue;
    const conf = similarity(norm, normalize(m.sourceName));
    const blended = m.confidence ? Math.min(conf, m.confidence) : conf;
    if (!best || blended > best.conf) {
      best = { sku: m.matchedSku, name: m.matchedName, conf: blended };
    }
  }
  if (best && best.conf >= MIN_MATCH_CONFIDENCE) {
    return {
      matched: true,
      matchedSku: best.sku,
      matchedName: best.name,
      confidence: best.conf,
      source: "match_cache",
    };
  }

  return { matched: false, matchedSku: null, matchedName: null, confidence: 0, source: "none" };
}

/** Persist a confirmed match so future orders can reuse it. */
export async function rememberMatch(
  userId: string,
  sourceName: string,
  matchedSku: string,
  matchedName: string | null,
  storeId: string | null,
  confidence: number,
) {
  await db.insert(doordashItemMatchesTable).values({
    userId,
    sourceName,
    matchedSku,
    matchedName,
    storeId,
    confidence,
    source: "siri",
  });
}
