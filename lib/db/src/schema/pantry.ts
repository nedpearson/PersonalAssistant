import {
  date,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const pantryItemsTable = pgTable(
  "pantry_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    normalizedName: text("normalized_name").notNull().default(""),
    category: varchar("category", { length: 64 }),
    location: varchar("location", { length: 32 }).notNull().default("pantry"),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: varchar("unit", { length: 32 }),
    expiresOn: date("expires_on"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    uniqueIndex("pantry_items_user_norm_unique").on(t.userId, t.normalizedName),
    index("pantry_items_user_idx").on(t.userId),
    index("pantry_items_category_idx").on(t.category),
    index("pantry_items_location_idx").on(t.location),
    index("pantry_items_expires_idx").on(t.expiresOn),
    index("pantry_items_updated_idx").on(t.updatedAt),
    index("pantry_items_sync_idx").on(t.syncVersion),
    index("pantry_items_deleted_idx").on(t.deletedAt),
    index("pantry_items_status_idx").on(t.status),
    index("pantry_items_source_idx").on(t.source),
  ],
);

export const fridgeScansTable = pgTable(
  "fridge_scans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    imageUrl: text("image_url").notNull(),
    scannedAt: timestamp("scanned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    visionModel: varchar("vision_model", { length: 64 }),
    summary: text("summary"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("fridge_scans_user_idx").on(t.userId),
    index("fridge_scans_scanned_idx").on(t.scannedAt),
    index("fridge_scans_updated_idx").on(t.updatedAt),
    index("fridge_scans_sync_idx").on(t.syncVersion),
    index("fridge_scans_deleted_idx").on(t.deletedAt),
    index("fridge_scans_status_idx").on(t.status),
    index("fridge_scans_source_idx").on(t.source),
  ],
);

export const fridgeDetectedItemsTable = pgTable(
  "fridge_detected_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    scanId: uuid("scan_id")
      .notNull()
      .references(() => fridgeScansTable.id, { onDelete: "cascade" }),
    pantryItemId: uuid("pantry_item_id").references(() => pantryItemsTable.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    category: varchar("category", { length: 64 }),
    confidence: doublePrecision("confidence"),
    estimatedQuantity: doublePrecision("estimated_quantity"),
    unit: varchar("unit", { length: 32 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("fridge_detected_items_user_idx").on(t.userId),
    index("fridge_detected_items_scan_idx").on(t.scanId),
    index("fridge_detected_items_pantry_idx").on(t.pantryItemId),
    index("fridge_detected_items_category_idx").on(t.category),
    index("fridge_detected_items_updated_idx").on(t.updatedAt),
    index("fridge_detected_items_sync_idx").on(t.syncVersion),
    index("fridge_detected_items_deleted_idx").on(t.deletedAt),
    index("fridge_detected_items_status_idx").on(t.status),
    index("fridge_detected_items_source_idx").on(t.source),
  ],
);

export const insertPantryItemSchema = createInsertSchema(pantryItemsTable);
export const selectPantryItemSchema = createSelectSchema(pantryItemsTable);
export type PantryItem = typeof pantryItemsTable.$inferSelect;
export type InsertPantryItem = typeof pantryItemsTable.$inferInsert;

export const insertFridgeScanSchema = createInsertSchema(fridgeScansTable);
export const selectFridgeScanSchema = createSelectSchema(fridgeScansTable);
export type FridgeScan = typeof fridgeScansTable.$inferSelect;
export type InsertFridgeScan = typeof fridgeScansTable.$inferInsert;

export const insertFridgeDetectedItemSchema = createInsertSchema(fridgeDetectedItemsTable);
export const selectFridgeDetectedItemSchema = createSelectSchema(fridgeDetectedItemsTable);
export type FridgeDetectedItem = typeof fridgeDetectedItemsTable.$inferSelect;
export type InsertFridgeDetectedItem = typeof fridgeDetectedItemsTable.$inferInsert;
