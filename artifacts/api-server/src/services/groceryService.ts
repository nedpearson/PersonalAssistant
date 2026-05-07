import { db, groceryListsTable, groceryItemsTable, groceryCategoriesTable } from "@workspace/db";
import { eq, and, isNull, desc, asc, sql, inArray, gte, lte } from "drizzle-orm";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ListGroceryItemsFilter {
  listId?: string | null;
  categoryId?: string;
  purchased?: boolean;
  favorite?: boolean;
  mealGenerated?: boolean;
  doorDashReady?: boolean;
}

export interface CreateGroceryListData {
  name: string;
  description?: string;
  isDefault?: boolean;
  storePreference?: string;
  color?: string;
}

export interface UpdateGroceryListData {
  name?: string;
  description?: string | null;
  isDefault?: boolean;
  storePreference?: string | null;
  color?: string | null;
}

export interface CreateGroceryItemData {
  listId?: string | null;
  categoryId?: string | null;
  name: string;
  quantity?: number;
  unit?: string;
  notes?: string;
  storePreference?: string;
  isFavorite?: boolean;
  mealGenerated?: boolean;
  fridgeScanGenerated?: boolean;
  doorDashReady?: boolean;
}

export interface UpdateGroceryItemData {
  listId?: string | null;
  categoryId?: string | null;
  name?: string;
  quantity?: number;
  unit?: string | null;
  notes?: string | null;
  storePreference?: string | null;
  purchased?: boolean;
  isFavorite?: boolean;
  mealGenerated?: boolean;
  fridgeScanGenerated?: boolean;
  doorDashReady?: boolean;
}

export interface CreateGroceryCategoryData {
  name: string;
  sortOrder?: number;
  icon?: string;
  color?: string;
}

export interface UpdateGroceryCategoryData {
  name?: string;
  sortOrder?: number;
  icon?: string | null;
  color?: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function enrichItemsWithCategory(
  items: (typeof groceryItemsTable.$inferSelect)[],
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

// ─── Grocery Lists ────────────────────────────────────────────────────────────

export async function listGroceryLists(userId: string) {
  return db
    .select()
    .from(groceryListsTable)
    .where(and(eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)))
    .orderBy(desc(groceryListsTable.isDefault), asc(groceryListsTable.createdAt));
}

export async function getOrCreateDefaultList(userId: string) {
  const existing = await db
    .select()
    .from(groceryListsTable)
    .where(
      and(
        eq(groceryListsTable.userId, userId),
        eq(groceryListsTable.isDefault, 1),
        isNull(groceryListsTable.deletedAt),
      ),
    )
    .limit(1);

  if (existing[0]) return existing[0];

  const [created] = await db
    .insert(groceryListsTable)
    .values({ userId, name: "My List", isDefault: 1 })
    .returning();
  return created;
}

export async function createGroceryList(userId: string, data: CreateGroceryListData) {
  if (data.isDefault) {
    await db
      .update(groceryListsTable)
      .set({ isDefault: 0, updatedAt: new Date() })
      .where(and(eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)));
  }
  const [list] = await db
    .insert(groceryListsTable)
    .values({
      userId,
      name: data.name,
      description: data.description ?? null,
      isDefault: data.isDefault ? 1 : 0,
      storePreference: data.storePreference ?? null,
      color: data.color ?? null,
    })
    .returning();
  return list;
}

export async function getGroceryList(userId: string, listId: string) {
  const [list] = await db
    .select()
    .from(groceryListsTable)
    .where(and(eq(groceryListsTable.id, listId), eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)))
    .limit(1);
  return list ?? null;
}

export async function getGroceryListWithItems(userId: string, listId: string) {
  const list = await getGroceryList(userId, listId);
  if (!list) return null;
  const rawItems = await db
    .select()
    .from(groceryItemsTable)
    .where(and(eq(groceryItemsTable.userId, userId), eq(groceryItemsTable.listId, listId), isNull(groceryItemsTable.deletedAt)))
    .orderBy(asc(groceryItemsTable.sortOrder), asc(groceryItemsTable.createdAt));
  const items = await enrichItemsWithCategory(rawItems, userId);
  return { list, items };
}

export async function updateGroceryList(userId: string, listId: string, data: UpdateGroceryListData) {
  if (data.isDefault) {
    await db
      .update(groceryListsTable)
      .set({ isDefault: 0, updatedAt: new Date() })
      .where(and(eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)));
  }
  const update: Partial<typeof groceryListsTable.$inferInsert> = { updatedAt: new Date() };
  if (data.name !== undefined) update.name = data.name;
  if ("description" in data) update.description = data.description ?? null;
  if (data.isDefault !== undefined) update.isDefault = data.isDefault ? 1 : 0;
  if ("storePreference" in data) update.storePreference = data.storePreference ?? null;
  if ("color" in data) update.color = data.color ?? null;

  const [updated] = await db
    .update(groceryListsTable)
    .set(update)
    .where(and(eq(groceryListsTable.id, listId), eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function deleteGroceryList(userId: string, listId: string) {
  const [deleted] = await db
    .update(groceryListsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(groceryListsTable.id, listId), eq(groceryListsTable.userId, userId), isNull(groceryListsTable.deletedAt)))
    .returning();
  return deleted ?? null;
}

export async function repeatLastWeek(userId: string, listId: string) {
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const twoWeeksAgo = new Date();
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  const lastWeekItems = await db
    .select()
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.purchased, 1),
        isNull(groceryItemsTable.deletedAt),
        gte(groceryItemsTable.purchasedAt, twoWeeksAgo),
        lte(groceryItemsTable.purchasedAt, oneWeekAgo),
      ),
    )
    .orderBy(asc(groceryItemsTable.name));

  if (lastWeekItems.length === 0) return { added: 0, items: [] };

  const inserted = await db
    .insert(groceryItemsTable)
    .values(
      lastWeekItems.map((item) => ({
        userId,
        listId,
        categoryId: item.categoryId,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        notes: item.notes,
        storePreference: item.storePreference,
        purchased: 0,
        isFavorite: item.isFavorite,
        source: "web" as const,
      })),
    )
    .returning();

  const enriched = await enrichItemsWithCategory(inserted, userId);
  return { added: inserted.length, items: enriched };
}

export async function clearPurchasedItems(userId: string, listId: string) {
  await db
    .update(groceryItemsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.listId, listId),
        eq(groceryItemsTable.purchased, 1),
        isNull(groceryItemsTable.deletedAt),
      ),
    );
  return { ok: true };
}

// ─── Grocery Items ────────────────────────────────────────────────────────────

export async function listGroceryItems(userId: string, filter: ListGroceryItemsFilter = {}) {
  const conditions = [eq(groceryItemsTable.userId, userId), isNull(groceryItemsTable.deletedAt)];

  if (filter.listId !== undefined) {
    if (filter.listId === null) {
      conditions.push(isNull(groceryItemsTable.listId));
    } else {
      conditions.push(eq(groceryItemsTable.listId, filter.listId));
    }
  }
  if (filter.categoryId) conditions.push(eq(groceryItemsTable.categoryId, filter.categoryId));
  if (filter.purchased !== undefined)
    conditions.push(eq(groceryItemsTable.purchased, filter.purchased ? 1 : 0));
  if (filter.favorite !== undefined)
    conditions.push(eq(groceryItemsTable.isFavorite, filter.favorite ? 1 : 0));
  if (filter.mealGenerated !== undefined)
    conditions.push(eq(groceryItemsTable.mealGenerated, filter.mealGenerated ? 1 : 0));
  if (filter.doorDashReady !== undefined)
    conditions.push(eq(groceryItemsTable.doorDashReady, filter.doorDashReady ? 1 : 0));

  const rawItems = await db
    .select()
    .from(groceryItemsTable)
    .where(and(...conditions))
    .orderBy(asc(groceryItemsTable.sortOrder), asc(groceryItemsTable.purchased), asc(groceryItemsTable.name));

  return enrichItemsWithCategory(rawItems, userId);
}

export async function createGroceryItem(userId: string, data: CreateGroceryItemData) {
  const [item] = await db
    .insert(groceryItemsTable)
    .values({
      userId,
      listId: data.listId ?? null,
      categoryId: data.categoryId ?? null,
      name: data.name,
      quantity: data.quantity ?? 1,
      unit: data.unit ?? null,
      notes: data.notes ?? null,
      storePreference: data.storePreference ?? null,
      isFavorite: data.isFavorite ? 1 : 0,
      mealGenerated: data.mealGenerated ? 1 : 0,
      fridgeScanGenerated: data.fridgeScanGenerated ? 1 : 0,
      doorDashReady: data.doorDashReady ? 1 : 0,
      source: "web",
    })
    .returning();
  const enriched = await enrichItemsWithCategory([item], userId);
  return enriched[0];
}

export async function getGroceryItem(userId: string, itemId: string) {
  const [item] = await db
    .select()
    .from(groceryItemsTable)
    .where(
      and(eq(groceryItemsTable.id, itemId), eq(groceryItemsTable.userId, userId), isNull(groceryItemsTable.deletedAt)),
    )
    .limit(1);
  if (!item) return null;
  const enriched = await enrichItemsWithCategory([item], userId);
  return enriched[0];
}

export async function updateGroceryItem(userId: string, itemId: string, data: UpdateGroceryItemData) {
  const update: Partial<typeof groceryItemsTable.$inferInsert> = { updatedAt: new Date() };

  if (data.name !== undefined) update.name = data.name;
  if (data.quantity !== undefined) update.quantity = data.quantity;
  if ("unit" in data) update.unit = data.unit ?? null;
  if ("notes" in data) update.notes = data.notes ?? null;
  if ("storePreference" in data) update.storePreference = data.storePreference ?? null;
  if ("listId" in data) update.listId = data.listId ?? null;
  if ("categoryId" in data) update.categoryId = data.categoryId ?? null;
  if (data.purchased !== undefined) {
    update.purchased = data.purchased ? 1 : 0;
    update.purchasedAt = data.purchased ? new Date() : null;
  }
  if (data.isFavorite !== undefined) update.isFavorite = data.isFavorite ? 1 : 0;
  if (data.mealGenerated !== undefined) update.mealGenerated = data.mealGenerated ? 1 : 0;
  if (data.fridgeScanGenerated !== undefined) update.fridgeScanGenerated = data.fridgeScanGenerated ? 1 : 0;
  if (data.doorDashReady !== undefined) update.doorDashReady = data.doorDashReady ? 1 : 0;

  const [updated] = await db
    .update(groceryItemsTable)
    .set(update)
    .where(
      and(eq(groceryItemsTable.id, itemId), eq(groceryItemsTable.userId, userId), isNull(groceryItemsTable.deletedAt)),
    )
    .returning();
  if (!updated) return null;
  const enriched = await enrichItemsWithCategory([updated], userId);
  return enriched[0];
}

export async function toggleGroceryItem(userId: string, itemId: string) {
  const item = await getGroceryItem(userId, itemId);
  if (!item) return null;
  return updateGroceryItem(userId, itemId, { purchased: item.purchased === 0 });
}

export async function deleteGroceryItem(userId: string, itemId: string) {
  const [deleted] = await db
    .update(groceryItemsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(eq(groceryItemsTable.id, itemId), eq(groceryItemsTable.userId, userId), isNull(groceryItemsTable.deletedAt)),
    )
    .returning();
  return deleted ?? null;
}

export async function listFrequentItems(userId: string, limit = 20) {
  const rows = await db
    .select({
      name: groceryItemsTable.name,
      categoryId: groceryItemsTable.categoryId,
      unit: groceryItemsTable.unit,
      purchaseCount: sql<number>`count(*)::int`,
      lastPurchasedAt: sql<Date | null>`max(${groceryItemsTable.purchasedAt})`,
    })
    .from(groceryItemsTable)
    .where(
      and(
        eq(groceryItemsTable.userId, userId),
        eq(groceryItemsTable.purchased, 1),
        isNull(groceryItemsTable.deletedAt),
      ),
    )
    .groupBy(groceryItemsTable.name, groceryItemsTable.categoryId, groceryItemsTable.unit)
    .orderBy(desc(sql`count(*)`))
    .limit(limit);

  const catIds = [...new Set(rows.map((r) => r.categoryId).filter(Boolean) as string[])];
  const cats: { id: string; name: string }[] =
    catIds.length > 0
      ? await db
          .select({ id: groceryCategoriesTable.id, name: groceryCategoriesTable.name })
          .from(groceryCategoriesTable)
          .where(and(eq(groceryCategoriesTable.userId, userId), inArray(groceryCategoriesTable.id, catIds)))
      : [];
  const catMap = new Map(cats.map((c) => [c.id, c.name]));

  return rows.map((r) => ({
    name: r.name,
    categoryId: r.categoryId ?? null,
    categoryName: r.categoryId ? (catMap.get(r.categoryId) ?? null) : null,
    unit: r.unit ?? null,
    purchaseCount: r.purchaseCount,
    lastPurchasedAt: r.lastPurchasedAt ?? null,
  }));
}

// ─── Grocery Categories ───────────────────────────────────────────────────────

const DEFAULT_CATEGORIES = [
  { name: "Produce", icon: "🥦", color: "#22c55e", sortOrder: 0 },
  { name: "Dairy", icon: "🥛", color: "#3b82f6", sortOrder: 1 },
  { name: "Meat", icon: "🥩", color: "#ef4444", sortOrder: 2 },
  { name: "Frozen", icon: "🧊", color: "#06b6d4", sortOrder: 3 },
  { name: "Pantry", icon: "🫙", color: "#f59e0b", sortOrder: 4 },
  { name: "Drinks", icon: "🧃", color: "#8b5cf6", sortOrder: 5 },
  { name: "Snacks", icon: "🍿", color: "#f97316", sortOrder: 6 },
  { name: "Household", icon: "🏠", color: "#6b7280", sortOrder: 7 },
  { name: "School Lunch", icon: "🎒", color: "#ec4899", sortOrder: 8 },
  { name: "Kids", icon: "🧸", color: "#d946ef", sortOrder: 9 },
  { name: "Cleaning", icon: "🧹", color: "#14b8a6", sortOrder: 10 },
  { name: "Toiletries", icon: "🧴", color: "#0ea5e9", sortOrder: 11 },
  { name: "Pet", icon: "🐾", color: "#84cc16", sortOrder: 12 },
  { name: "Other", icon: "📦", color: "#9ca3af", sortOrder: 13 },
];

export async function listGroceryCategories(userId: string) {
  const existing = await db
    .select()
    .from(groceryCategoriesTable)
    .where(and(eq(groceryCategoriesTable.userId, userId), isNull(groceryCategoriesTable.deletedAt)))
    .orderBy(asc(groceryCategoriesTable.sortOrder), asc(groceryCategoriesTable.name));

  if (existing.length > 0) return existing;

  // Auto-seed default categories for new users
  const seeded = await db
    .insert(groceryCategoriesTable)
    .values(DEFAULT_CATEGORIES.map((c) => ({ userId, ...c })))
    .returning();
  return seeded.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
}

export async function createGroceryCategory(userId: string, data: CreateGroceryCategoryData) {
  const [cat] = await db
    .insert(groceryCategoriesTable)
    .values({
      userId,
      name: data.name,
      sortOrder: data.sortOrder ?? 0,
      icon: data.icon ?? null,
      color: data.color ?? null,
    })
    .returning();
  return cat;
}

export async function updateGroceryCategory(
  userId: string,
  categoryId: string,
  data: UpdateGroceryCategoryData,
) {
  const update: Partial<typeof groceryCategoriesTable.$inferInsert> = { updatedAt: new Date() };
  if (data.name !== undefined) update.name = data.name;
  if (data.sortOrder !== undefined) update.sortOrder = data.sortOrder;
  if ("icon" in data) update.icon = data.icon ?? null;
  if ("color" in data) update.color = data.color ?? null;

  const [updated] = await db
    .update(groceryCategoriesTable)
    .set(update)
    .where(
      and(
        eq(groceryCategoriesTable.id, categoryId),
        eq(groceryCategoriesTable.userId, userId),
        isNull(groceryCategoriesTable.deletedAt),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function deleteGroceryCategory(userId: string, categoryId: string) {
  const [deleted] = await db
    .update(groceryCategoriesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(groceryCategoriesTable.id, categoryId),
        eq(groceryCategoriesTable.userId, userId),
        isNull(groceryCategoriesTable.deletedAt),
      ),
    )
    .returning();
  return deleted ?? null;
}

export async function findItemByName(userId: string, name: string, listId?: string) {
  const norm = name.trim().toLowerCase();
  if (!norm) return null;
  const conditions = [
    eq(groceryItemsTable.userId, userId),
    isNull(groceryItemsTable.deletedAt),
    eq(groceryItemsTable.purchased, 0),
    sql`lower(${groceryItemsTable.name}) like ${`%${norm}%`}`,
  ];
  if (listId) conditions.push(eq(groceryItemsTable.listId, listId));
  const rows = await db
    .select()
    .from(groceryItemsTable)
    .where(and(...conditions))
    .orderBy(asc(groceryItemsTable.purchased), asc(groceryItemsTable.name))
    .limit(5);
  return rows;
}

export async function markPurchasedByName(
  userId: string,
  name: string,
  listId?: string,
): Promise<{ status: "matched" | "ambiguous" | "not_found"; matched?: typeof groceryItemsTable.$inferSelect; candidates?: (typeof groceryItemsTable.$inferSelect)[] }> {
  const matches = await findItemByName(userId, name, listId);
  if (!matches || matches.length === 0) return { status: "not_found" };
  const norm = name.trim().toLowerCase();
  const exact = matches.find((m) => m.name.toLowerCase() === norm);
  if (exact || matches.length === 1) {
    const target = exact ?? matches[0];
    const [updated] = await db
      .update(groceryItemsTable)
      .set({ purchased: 1, purchasedAt: new Date(), updatedAt: new Date() })
      .where(eq(groceryItemsTable.id, target.id))
      .returning();
    return { status: "matched", matched: updated };
  }
  return { status: "ambiguous", candidates: matches };
}
