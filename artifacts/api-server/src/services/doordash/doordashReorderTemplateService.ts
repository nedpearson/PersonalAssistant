/**
 * Reorder templates — saved snapshots of past orders the user wants to repeat.
 */
import { db } from "@workspace/db";
import {
  doordashOrderDraftItemsTable,
  doordashOrderDraftsTable,
  doordashReorderTemplatesTable,
} from "@workspace/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Source } from "@workspace/db";

export interface TemplateItemSnapshot {
  name: string;
  quantity?: number;
  unit?: string | null;
  modifiers?: Array<{ name: string; quantity: number }>;
  specialInstructions?: string | null;
}

export interface TemplateSnapshot {
  items: TemplateItemSnapshot[];
  notes?: string | null;
  specialInstructions?: string | null;
  substitutionPolicy?: string | null;
  handoffMode?: string | null;
}

export async function listTemplates(userId: string) {
  return db
    .select()
    .from(doordashReorderTemplatesTable)
    .where(
      and(
        eq(doordashReorderTemplatesTable.userId, userId),
        isNull(doordashReorderTemplatesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashReorderTemplatesTable.lastUsedAt), desc(doordashReorderTemplatesTable.updatedAt));
}

export async function getTemplate(userId: string, templateId: string) {
  const [row] = await db
    .select()
    .from(doordashReorderTemplatesTable)
    .where(
      and(
        eq(doordashReorderTemplatesTable.id, templateId),
        eq(doordashReorderTemplatesTable.userId, userId),
        isNull(doordashReorderTemplatesTable.deletedAt),
      ),
    );
  return row ?? null;
}

export async function createTemplate(
  userId: string,
  input: {
    name: string;
    vertical?: string;
    merchantId?: string | null;
    merchantName?: string | null;
    deliveryAddressId?: string | null;
    snapshot: TemplateSnapshot;
  },
  source: Source = "web",
) {
  const [row] = await db
    .insert(doordashReorderTemplatesTable)
    .values({
      userId,
      name: input.name,
      vertical: input.vertical ?? "restaurant",
      merchantId: input.merchantId ?? null,
      merchantName: input.merchantName ?? null,
      deliveryAddressId: input.deliveryAddressId ?? null,
      snapshot: input.snapshot as unknown as Record<string, unknown>,
      source,
    })
    .returning();
  return row;
}

export async function deleteTemplate(userId: string, templateId: string) {
  const [row] = await db
    .update(doordashReorderTemplatesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(doordashReorderTemplatesTable.id, templateId),
        eq(doordashReorderTemplatesTable.userId, userId),
        isNull(doordashReorderTemplatesTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function markTemplateUsed(userId: string, templateId: string) {
  await db
    .update(doordashReorderTemplatesTable)
    .set({ lastUsedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(doordashReorderTemplatesTable.id, templateId),
        eq(doordashReorderTemplatesTable.userId, userId),
      ),
    );
}

/** Snapshot the most recent draft (with items) into a template. */
export async function createTemplateFromLatestDraft(
  userId: string,
  name: string,
  source: Source = "web",
) {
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

  const snapshot: TemplateSnapshot = {
    items: items.map((it) => ({
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
      modifiers: [],
      specialInstructions: it.specialInstructions,
    })),
    notes: draft.notes,
    specialInstructions: draft.specialInstructions,
    substitutionPolicy: draft.substitutionPolicy,
    handoffMode: draft.handoffMode,
  };

  return createTemplate(
    userId,
    {
      name,
      vertical: draft.vertical,
      merchantId: draft.merchantId,
      merchantName: draft.storeName,
      deliveryAddressId: draft.deliveryAddressId,
      snapshot,
    },
    source,
  );
}
