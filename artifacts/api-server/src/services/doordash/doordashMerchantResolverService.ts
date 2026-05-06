/**
 * Merchant Resolver — turns a free-form merchant name into a DoorDash store
 * URL we can deep-link to. We don't have DoorDash's private merchant API, so
 * we build a search URL when the storeId is unknown. If the user has a saved
 * store preference (label "preferred_store_id" / "preferred_store_name") we
 * prefer that; otherwise we fall back to a search URL.
 */
import { db } from "@workspace/db";
import { doordashPreferencesTable } from "@workspace/db/schema";
import { and, eq, isNull } from "drizzle-orm";

export interface ResolvedMerchant {
  storeId: string | null;
  storeName: string | null;
  storeUrl: string;
  source: "preference" | "search";
}

export async function resolveMerchant(
  userId: string,
  merchantName: string | null,
  category: string | null,
): Promise<ResolvedMerchant> {
  const prefs = await db
    .select()
    .from(doordashPreferencesTable)
    .where(
      and(
        eq(doordashPreferencesTable.userId, userId),
        isNull(doordashPreferencesTable.deletedAt),
      ),
    );
  const map = Object.fromEntries(prefs.map((p) => [p.label, p.value]));

  // If the user already has a saved preferred store and the caller did not
  // specify a different merchant, use it.
  if (!merchantName && map["preferred_store_id"]) {
    return {
      storeId: map["preferred_store_id"] ?? null,
      storeName: map["preferred_store_name"] ?? null,
      storeUrl: map["preferred_store_url"] ?? `https://www.doordash.com/store/${map["preferred_store_id"]}/`,
      source: "preference",
    };
  }

  // Search-based fallback: DoorDash exposes a public search URL.
  const query = merchantName ?? (category === "grocery" ? "grocery" : category === "convenience" ? "convenience" : "");
  const url = query
    ? `https://www.doordash.com/search/store/?q=${encodeURIComponent(query)}`
    : "https://www.doordash.com/";

  return {
    storeId: null,
    storeName: merchantName,
    storeUrl: url,
    source: "search",
  };
}
