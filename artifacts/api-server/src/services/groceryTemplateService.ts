import { db, groceryTemplatesTable, groceryTemplateItemsTable, groceryItemsTable, groceryCategoriesTable } from "@workspace/db";
import { eq, and, isNull, asc, inArray } from "drizzle-orm";
import { createGroceryItem } from "./groceryService";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface CreateGroceryTemplateData {
  name: string;
  description?: string;
}

export interface UpdateGroceryTemplateData {
  name?: string;
  description?: string | null;
}

export interface CreateGroceryTemplateItemData {
  categoryId?: string | null;
  name: string;
  quantity?: number;
  unit?: string;
  sortOrder?: number;
}

export interface UpdateGroceryTemplateItemData {
  categoryId?: string | null;
  name?: string;
  quantity?: number;
  unit?: string | null;
  sortOrder?: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function enrichTemplateItems(
  items: (typeof groceryTemplateItemsTable.$inferSelect)[],
  userId: string,
) {
  if (items.length === 0) return items.map((i) => ({ ...i, categoryName: null as string | null }));

  const catIds = [...new Set(items.map((i) => i.categoryId).filter(Boolean) as string[])];
  const cats: { id: string; name: string }[] =
    catIds.length > 0
      ? await db
          .select({ id: groceryCategoriesTable.id, name: groceryCategoriesTable.name })
          .from(groceryCategoriesTable)
          .where(and(eq(groceryCategoriesTable.userId, userId), inArray(groceryCategoriesTable.id, catIds)))
      : [];
  const catMap = new Map(cats.map((c) => [c.id, c.name]));
  return items.map((i) => ({
    ...i,
    categoryName: i.categoryId ? (catMap.get(i.categoryId) ?? null) : null,
  }));
}

// ─── Templates ────────────────────────────────────────────────────────────────

export async function listGroceryTemplates(userId: string) {
  return db
    .select()
    .from(groceryTemplatesTable)
    .where(and(eq(groceryTemplatesTable.userId, userId), isNull(groceryTemplatesTable.deletedAt)))
    .orderBy(asc(groceryTemplatesTable.name));
}

export async function createGroceryTemplate(userId: string, data: CreateGroceryTemplateData) {
  const [template] = await db
    .insert(groceryTemplatesTable)
    .values({ userId, name: data.name, description: data.description ?? null })
    .returning();
  return template;
}

export async function getGroceryTemplate(userId: string, templateId: string) {
  const [template] = await db
    .select()
    .from(groceryTemplatesTable)
    .where(
      and(
        eq(groceryTemplatesTable.id, templateId),
        eq(groceryTemplatesTable.userId, userId),
        isNull(groceryTemplatesTable.deletedAt),
      ),
    )
    .limit(1);
  return template ?? null;
}

export async function getGroceryTemplateWithItems(userId: string, templateId: string) {
  const template = await getGroceryTemplate(userId, templateId);
  if (!template) return null;
  const rawItems = await db
    .select()
    .from(groceryTemplateItemsTable)
    .where(
      and(
        eq(groceryTemplateItemsTable.templateId, templateId),
        eq(groceryTemplateItemsTable.userId, userId),
        isNull(groceryTemplateItemsTable.deletedAt),
      ),
    )
    .orderBy(asc(groceryTemplateItemsTable.sortOrder), asc(groceryTemplateItemsTable.name));
  const items = await enrichTemplateItems(rawItems, userId);
  return { template, items };
}

export async function updateGroceryTemplate(
  userId: string,
  templateId: string,
  data: UpdateGroceryTemplateData,
) {
  const update: Partial<typeof groceryTemplatesTable.$inferInsert> = { updatedAt: new Date() };
  if (data.name !== undefined) update.name = data.name;
  if ("description" in data) update.description = data.description ?? null;

  const [updated] = await db
    .update(groceryTemplatesTable)
    .set(update)
    .where(
      and(
        eq(groceryTemplatesTable.id, templateId),
        eq(groceryTemplatesTable.userId, userId),
        isNull(groceryTemplatesTable.deletedAt),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function deleteGroceryTemplate(userId: string, templateId: string) {
  const [deleted] = await db
    .update(groceryTemplatesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(groceryTemplatesTable.id, templateId),
        eq(groceryTemplatesTable.userId, userId),
        isNull(groceryTemplatesTable.deletedAt),
      ),
    )
    .returning();
  return deleted ?? null;
}

export async function applyGroceryTemplate(
  userId: string,
  templateId: string,
  listId: string | null,
  skipDuplicates = true,
) {
  const result = await getGroceryTemplateWithItems(userId, templateId);
  if (!result) return null;
  const { items: templateItems } = result;

  let existing: string[] = [];
  if (skipDuplicates && listId) {
    const existingItems = await db
      .select({ name: groceryItemsTable.name })
      .from(groceryItemsTable)
      .where(
        and(
          eq(groceryItemsTable.userId, userId),
          eq(groceryItemsTable.listId, listId),
          isNull(groceryItemsTable.deletedAt),
        ),
      );
    existing = existingItems.map((i) => i.name.toLowerCase());
  }

  const toAdd = skipDuplicates
    ? templateItems.filter((ti) => !existing.includes(ti.name.toLowerCase()))
    : templateItems;

  const added = await Promise.all(
    toAdd.map((ti) =>
      createGroceryItem(userId, {
        listId: listId ?? undefined,
        categoryId: ti.categoryId ?? undefined,
        name: ti.name,
        quantity: ti.quantity,
        unit: ti.unit ?? undefined,
      }),
    ),
  );

  return { added: added.length, items: added };
}

// ─── Template Items ───────────────────────────────────────────────────────────

export async function listGroceryTemplateItems(userId: string, templateId: string) {
  const rawItems = await db
    .select()
    .from(groceryTemplateItemsTable)
    .where(
      and(
        eq(groceryTemplateItemsTable.templateId, templateId),
        eq(groceryTemplateItemsTable.userId, userId),
        isNull(groceryTemplateItemsTable.deletedAt),
      ),
    )
    .orderBy(asc(groceryTemplateItemsTable.sortOrder), asc(groceryTemplateItemsTable.name));
  return enrichTemplateItems(rawItems, userId);
}

export async function addGroceryTemplateItem(
  userId: string,
  templateId: string,
  data: CreateGroceryTemplateItemData,
) {
  const [item] = await db
    .insert(groceryTemplateItemsTable)
    .values({
      userId,
      templateId,
      categoryId: data.categoryId ?? null,
      name: data.name,
      quantity: data.quantity ?? 1,
      unit: data.unit ?? null,
      sortOrder: data.sortOrder ?? 0,
      source: "web",
    })
    .returning();
  const enriched = await enrichTemplateItems([item], userId);
  return enriched[0];
}

export async function updateGroceryTemplateItem(
  userId: string,
  templateId: string,
  itemId: string,
  data: UpdateGroceryTemplateItemData,
) {
  const update: Partial<typeof groceryTemplateItemsTable.$inferInsert> = { updatedAt: new Date() };
  if (data.name !== undefined) update.name = data.name;
  if (data.quantity !== undefined) update.quantity = data.quantity;
  if ("unit" in data) update.unit = data.unit ?? null;
  if ("categoryId" in data) update.categoryId = data.categoryId ?? null;
  if (data.sortOrder !== undefined) update.sortOrder = data.sortOrder;

  const [updated] = await db
    .update(groceryTemplateItemsTable)
    .set(update)
    .where(
      and(
        eq(groceryTemplateItemsTable.id, itemId),
        eq(groceryTemplateItemsTable.templateId, templateId),
        eq(groceryTemplateItemsTable.userId, userId),
        isNull(groceryTemplateItemsTable.deletedAt),
      ),
    )
    .returning();
  if (!updated) return null;
  const enriched = await enrichTemplateItems([updated], userId);
  return enriched[0];
}

export async function deleteGroceryTemplateItem(
  userId: string,
  templateId: string,
  itemId: string,
) {
  const [deleted] = await db
    .update(groceryTemplateItemsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(groceryTemplateItemsTable.id, itemId),
        eq(groceryTemplateItemsTable.templateId, templateId),
        eq(groceryTemplateItemsTable.userId, userId),
        isNull(groceryTemplateItemsTable.deletedAt),
      ),
    )
    .returning();
  return deleted ?? null;
}
