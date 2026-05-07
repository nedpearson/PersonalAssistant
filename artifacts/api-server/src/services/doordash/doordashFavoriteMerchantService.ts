/**
 * Favorite merchants — quick-pick list of stores the user reorders from.
 */
import { db } from "@workspace/db";
import { doordashFavoriteMerchantsTable } from "@workspace/db/schema";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Source } from "@workspace/db";

export interface FavoriteInput {
  name: string;
  vertical?: string;
  merchantId?: string | null;
  deepLinkUrl?: string | null;
  rank?: number;
}

export async function listFavorites(userId: string) {
  return db
    .select()
    .from(doordashFavoriteMerchantsTable)
    .where(
      and(
        eq(doordashFavoriteMerchantsTable.userId, userId),
        isNull(doordashFavoriteMerchantsTable.deletedAt),
      ),
    )
    .orderBy(asc(doordashFavoriteMerchantsTable.rank), asc(doordashFavoriteMerchantsTable.name));
}

export async function createFavorite(
  userId: string,
  input: FavoriteInput,
  source: Source = "web",
) {
  const [row] = await db
    .insert(doordashFavoriteMerchantsTable)
    .values({
      userId,
      name: input.name,
      vertical: input.vertical ?? "restaurant",
      merchantId: input.merchantId ?? null,
      deepLinkUrl: input.deepLinkUrl ?? null,
      rank: input.rank ?? 0,
      source,
    })
    .returning();
  return row;
}

export async function updateFavorite(
  userId: string,
  favoriteId: string,
  patch: Partial<FavoriteInput>,
) {
  const [row] = await db
    .update(doordashFavoriteMerchantsTable)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.vertical !== undefined ? { vertical: patch.vertical } : {}),
      ...(patch.merchantId !== undefined ? { merchantId: patch.merchantId } : {}),
      ...(patch.deepLinkUrl !== undefined ? { deepLinkUrl: patch.deepLinkUrl } : {}),
      ...(patch.rank !== undefined ? { rank: patch.rank } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(doordashFavoriteMerchantsTable.id, favoriteId),
        eq(doordashFavoriteMerchantsTable.userId, userId),
        isNull(doordashFavoriteMerchantsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function deleteFavorite(userId: string, favoriteId: string) {
  const [row] = await db
    .update(doordashFavoriteMerchantsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(doordashFavoriteMerchantsTable.id, favoriteId),
        eq(doordashFavoriteMerchantsTable.userId, userId),
        isNull(doordashFavoriteMerchantsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}
