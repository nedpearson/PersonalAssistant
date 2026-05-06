import {
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

// ─── Lists ────────────────────────────────────────────────────────────────────

export const groceryListsTable = pgTable(
  "grocery_lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 255 }).notNull(),
    description: text("description"),
    isDefault: integer("is_default").notNull().default(0),
    storePreference: varchar("store_preference", { length: 128 }),
    color: varchar("color", { length: 32 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("grocery_lists_user_idx").on(t.userId),
    index("grocery_lists_updated_idx").on(t.updatedAt),
    index("grocery_lists_sync_idx").on(t.syncVersion),
    index("grocery_lists_deleted_idx").on(t.deletedAt),
  ],
);

// ─── Categories ───────────────────────────────────────────────────────────────

export const groceryCategoriesTable = pgTable(
  "grocery_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 96 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    icon: varchar("icon", { length: 32 }),
    color: varchar("color", { length: 32 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("grocery_categories_user_idx").on(t.userId),
    index("grocery_categories_updated_idx").on(t.updatedAt),
    index("grocery_categories_sync_idx").on(t.syncVersion),
    index("grocery_categories_deleted_idx").on(t.deletedAt),
    index("grocery_categories_status_idx").on(t.status),
    index("grocery_categories_source_idx").on(t.source),
  ],
);

// ─── Items ────────────────────────────────────────────────────────────────────

export const groceryItemsTable = pgTable(
  "grocery_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    listId: uuid("list_id").references(() => groceryListsTable.id, {
      onDelete: "set null",
    }),
    categoryId: uuid("category_id").references(() => groceryCategoriesTable.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: varchar("unit", { length: 32 }),
    notes: text("notes"),
    storePreference: varchar("store_preference", { length: 128 }),
    sortOrder: integer("sort_order").notNull().default(0),
    purchased: integer("purchased").notNull().default(0),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }),
    isFavorite: integer("is_favorite").notNull().default(0),
    mealGenerated: integer("meal_generated").notNull().default(0),
    fridgeScanGenerated: integer("fridge_scan_generated").notNull().default(0),
    doorDashReady: integer("door_dash_ready").notNull().default(0),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("grocery_items_user_idx").on(t.userId),
    index("grocery_items_list_idx").on(t.listId),
    index("grocery_items_category_idx").on(t.categoryId),
    index("grocery_items_purchased_idx").on(t.purchased),
    index("grocery_items_updated_idx").on(t.updatedAt),
    index("grocery_items_sync_idx").on(t.syncVersion),
    index("grocery_items_deleted_idx").on(t.deletedAt),
    index("grocery_items_status_idx").on(t.status),
    index("grocery_items_source_idx").on(t.source),
  ],
);

// ─── Templates ────────────────────────────────────────────────────────────────

export const groceryTemplatesTable = pgTable(
  "grocery_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("grocery_templates_user_idx").on(t.userId),
    index("grocery_templates_updated_idx").on(t.updatedAt),
    index("grocery_templates_sync_idx").on(t.syncVersion),
    index("grocery_templates_deleted_idx").on(t.deletedAt),
    index("grocery_templates_status_idx").on(t.status),
    index("grocery_templates_source_idx").on(t.source),
  ],
);

export const groceryTemplateItemsTable = pgTable(
  "grocery_template_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    templateId: uuid("template_id")
      .notNull()
      .references(() => groceryTemplatesTable.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => groceryCategoriesTable.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: varchar("unit", { length: 32 }),
    sortOrder: integer("sort_order").notNull().default(0),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("grocery_template_items_user_idx").on(t.userId),
    index("grocery_template_items_template_idx").on(t.templateId),
    index("grocery_template_items_category_idx").on(t.categoryId),
    index("grocery_template_items_updated_idx").on(t.updatedAt),
    index("grocery_template_items_sync_idx").on(t.syncVersion),
    index("grocery_template_items_deleted_idx").on(t.deletedAt),
    index("grocery_template_items_status_idx").on(t.status),
    index("grocery_template_items_source_idx").on(t.source),
  ],
);

// ─── Drizzle-zod exports ──────────────────────────────────────────────────────

export const insertGroceryListSchema = createInsertSchema(groceryListsTable);
export const selectGroceryListSchema = createSelectSchema(groceryListsTable);
export type GroceryList = typeof groceryListsTable.$inferSelect;
export type InsertGroceryList = typeof groceryListsTable.$inferInsert;

export const insertGroceryCategorySchema = createInsertSchema(groceryCategoriesTable);
export const selectGroceryCategorySchema = createSelectSchema(groceryCategoriesTable);
export type GroceryCategory = typeof groceryCategoriesTable.$inferSelect;
export type InsertGroceryCategory = typeof groceryCategoriesTable.$inferInsert;

export const insertGroceryItemSchema = createInsertSchema(groceryItemsTable);
export const selectGroceryItemSchema = createSelectSchema(groceryItemsTable);
export type GroceryItem = typeof groceryItemsTable.$inferSelect;
export type InsertGroceryItem = typeof groceryItemsTable.$inferInsert;

export const insertGroceryTemplateSchema = createInsertSchema(groceryTemplatesTable);
export const selectGroceryTemplateSchema = createSelectSchema(groceryTemplatesTable);
export type GroceryTemplate = typeof groceryTemplatesTable.$inferSelect;
export type InsertGroceryTemplate = typeof groceryTemplatesTable.$inferInsert;

export const insertGroceryTemplateItemSchema = createInsertSchema(groceryTemplateItemsTable);
export const selectGroceryTemplateItemSchema = createSelectSchema(groceryTemplateItemsTable);
export type GroceryTemplateItem = typeof groceryTemplateItemsTable.$inferSelect;
export type InsertGroceryTemplateItem = typeof groceryTemplateItemsTable.$inferInsert;
