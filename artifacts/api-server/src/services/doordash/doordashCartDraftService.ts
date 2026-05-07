import { db } from "@workspace/db";
import {
  doordashOrderDraftItemsTable,
  doordashOrderDraftsTable,
} from "@workspace/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";

export interface DraftItemInput {
  name: string;
  quantity?: number;
  unit?: string | null;
  groceryItemId?: string;
  notes?: string | null;
}

export interface CreateDraftInput {
  userId: string;
  storeId?: string | null;
  storeName?: string | null;
  notes?: string | null;
  items: DraftItemInput[];
}

export async function createCartDraft(input: CreateDraftInput) {
  const [draft] = await db
    .insert(doordashOrderDraftsTable)
    .values({
      userId: input.userId,
      storeId: input.storeId ?? null,
      storeName: input.storeName ?? null,
      notes: input.notes ?? null,
      source: "siri",
    })
    .returning();

  if (input.items.length > 0) {
    await db.insert(doordashOrderDraftItemsTable).values(
      input.items.map((it) => ({
        userId: input.userId,
        draftId: draft.id,
        name: it.name,
        quantity: it.quantity ?? 1,
        unit: it.unit ?? null,
        groceryItemId: it.groceryItemId ?? undefined,
        source: "siri" as const,
      })),
    );
  }

  return draft;
}

export async function getDraftWithItems(userId: string, draftId: string) {
  const [draft] = await db
    .select()
    .from(doordashOrderDraftsTable)
    .where(
      and(
        eq(doordashOrderDraftsTable.id, draftId),
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
      ),
    );
  if (!draft) return null;

  const items = await db
    .select()
    .from(doordashOrderDraftItemsTable)
    .where(
      and(
        eq(doordashOrderDraftItemsTable.draftId, draftId),
        isNull(doordashOrderDraftItemsTable.deletedAt),
      ),
    );

  return { draft, items };
}

export async function getLatestDraft(userId: string) {
  const [draft] = await db
    .select()
    .from(doordashOrderDraftsTable)
    .where(
      and(
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashOrderDraftsTable.createdAt))
    .limit(1);

  if (!draft) return null;

  const items = await db
    .select()
    .from(doordashOrderDraftItemsTable)
    .where(
      and(
        eq(doordashOrderDraftItemsTable.draftId, draft.id),
        isNull(doordashOrderDraftItemsTable.deletedAt),
      ),
    );

  return { draft, items };
}

import { sql } from "drizzle-orm";

export async function findActiveDraftByMerchant(userId: string, merchantHint?: string) {
  const conditions = [
    eq(doordashOrderDraftsTable.userId, userId),
    isNull(doordashOrderDraftsTable.deletedAt),
    isNull(doordashOrderDraftsTable.handoffAt),
  ];
  if (merchantHint && merchantHint.trim()) {
    const norm = merchantHint.trim().toLowerCase();
    conditions.push(sql`lower(coalesce(${doordashOrderDraftsTable.storeName}, '')) like ${`%${norm}%`}`);
  }
  return db
    .select()
    .from(doordashOrderDraftsTable)
    .where(and(...conditions))
    .orderBy(desc(doordashOrderDraftsTable.createdAt))
    .limit(5);
}

export async function cancelDraft(userId: string, draftId: string) {
  const [updated] = await db
    .update(doordashOrderDraftsTable)
    .set({
      status: "cancelled",
      deletedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(doordashOrderDraftsTable.id, draftId),
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
      ),
    )
    .returning();
  return updated ?? null;
}
