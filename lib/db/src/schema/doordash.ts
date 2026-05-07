import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const doordashConnectionsTable = pgTable(
  "doordash_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    accountEmail: varchar("account_email", { length: 320 }),
    integrationMode: varchar("integration_mode", { length: 32 }).notNull().default("api"),
    accessTokenEncrypted: text("access_token_encrypted"),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_connections_user_idx").on(t.userId),
    index("doordash_connections_updated_idx").on(t.updatedAt),
    index("doordash_connections_sync_idx").on(t.syncVersion),
    index("doordash_connections_deleted_idx").on(t.deletedAt),
    index("doordash_connections_status_idx").on(t.status),
    index("doordash_connections_source_idx").on(t.source),
  ],
);

export const doordashPreferencesTable = pgTable(
  "doordash_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 64 }).notNull(),
    value: text("value").notNull(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_preferences_user_idx").on(t.userId),
    index("doordash_preferences_label_idx").on(t.label),
    index("doordash_preferences_updated_idx").on(t.updatedAt),
    index("doordash_preferences_sync_idx").on(t.syncVersion),
    index("doordash_preferences_deleted_idx").on(t.deletedAt),
    index("doordash_preferences_status_idx").on(t.status),
    index("doordash_preferences_source_idx").on(t.source),
  ],
);

export const doordashStorePreferencesTable = pgTable(
  "doordash_store_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    storeId: varchar("store_id", { length: 128 }).notNull(),
    storeName: text("store_name"),
    category: varchar("category", { length: 64 }),
    rank: integer("rank").notNull().default(0),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_store_preferences_user_idx").on(t.userId),
    index("doordash_store_preferences_store_idx").on(t.storeId),
    index("doordash_store_preferences_category_idx").on(t.category),
    index("doordash_store_preferences_updated_idx").on(t.updatedAt),
    index("doordash_store_preferences_sync_idx").on(t.syncVersion),
    index("doordash_store_preferences_deleted_idx").on(t.deletedAt),
    index("doordash_store_preferences_status_idx").on(t.status),
    index("doordash_store_preferences_source_idx").on(t.source),
  ],
);

export const doordashOrderDraftsTable = pgTable(
  "doordash_order_drafts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    storeId: varchar("store_id", { length: 128 }),
    storeName: text("store_name"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    currency: varchar("currency", { length: 8 }).notNull().default("USD"),
    notes: text("notes"),
    specialInstructions: text("special_instructions"),
    deliveryAddress: text("delivery_address"),
    deliveryAddressId: uuid("delivery_address_id"),
    merchantId: uuid("merchant_id"),
    vertical: varchar("vertical", { length: 32 }).notNull().default("grocery"),
    substitutionPolicy: varchar("substitution_policy", { length: 32 })
      .notNull()
      .default("best_match"),
    handoffMode: varchar("handoff_mode", { length: 32 })
      .notNull()
      .default("deeplink"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    handoffAt: timestamp("handoff_at", { withTimezone: true }),
    /**
     * Names of learned "pantry staple" ingredients that were silently filtered
     * out when this draft was built from a meal-plan recipe. Persisted so the
     * draft detail UI can show a "you usually have this — skipped: …" hint long
     * after the original toast/Alert is gone. Empty/null for non-meal-plan
     * drafts.
     */
    skippedStaples: jsonb("skipped_staples").$type<string[]>(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_order_drafts_user_idx").on(t.userId),
    index("doordash_order_drafts_store_idx").on(t.storeId),
    index("doordash_order_drafts_vertical_idx").on(t.vertical),
    index("doordash_order_drafts_merchant_idx").on(t.merchantId),
    index("doordash_order_drafts_updated_idx").on(t.updatedAt),
    index("doordash_order_drafts_sync_idx").on(t.syncVersion),
    index("doordash_order_drafts_deleted_idx").on(t.deletedAt),
    index("doordash_order_drafts_status_idx").on(t.status),
    index("doordash_order_drafts_source_idx").on(t.source),
  ],
);

export const doordashOrderDraftItemsTable = pgTable(
  "doordash_order_draft_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => doordashOrderDraftsTable.id, { onDelete: "cascade" }),
    groceryItemId: uuid("grocery_item_id"),
    name: text("name").notNull(),
    quantity: doublePrecision("quantity").notNull().default(1),
    unit: varchar("unit", { length: 32 }),
    unitPriceCents: integer("unit_price_cents"),
    matchedSku: varchar("matched_sku", { length: 128 }),
    matchedName: text("matched_name"),
    matchConfidence: doublePrecision("match_confidence"),
    unmatched: integer("unmatched").notNull().default(0),
    specialInstructions: text("special_instructions"),
    notes: text("notes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_order_draft_items_user_idx").on(t.userId),
    index("doordash_order_draft_items_draft_idx").on(t.draftId),
    index("doordash_order_draft_items_grocery_idx").on(t.groceryItemId),
    index("doordash_order_draft_items_updated_idx").on(t.updatedAt),
    index("doordash_order_draft_items_sync_idx").on(t.syncVersion),
    index("doordash_order_draft_items_deleted_idx").on(t.deletedAt),
    index("doordash_order_draft_items_status_idx").on(t.status),
    index("doordash_order_draft_items_source_idx").on(t.source),
  ],
);

export const doordashItemMatchesTable = pgTable(
  "doordash_item_matches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    sourceName: text("source_name").notNull(),
    matchedSku: varchar("matched_sku", { length: 128 }).notNull(),
    matchedName: text("matched_name"),
    storeId: varchar("store_id", { length: 128 }),
    confidence: doublePrecision("confidence"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_item_matches_user_idx").on(t.userId),
    index("doordash_item_matches_source_name_idx").on(t.sourceName),
    index("doordash_item_matches_sku_idx").on(t.matchedSku),
    index("doordash_item_matches_store_idx").on(t.storeId),
    index("doordash_item_matches_updated_idx").on(t.updatedAt),
    index("doordash_item_matches_sync_idx").on(t.syncVersion),
    index("doordash_item_matches_deleted_idx").on(t.deletedAt),
    index("doordash_item_matches_status_idx").on(t.status),
    index("doordash_item_matches_source_idx").on(t.source),
  ],
);

export const doordashHandoffLogsTable = pgTable(
  "doordash_handoff_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    draftId: uuid("draft_id")
      .notNull()
      .references(() => doordashOrderDraftsTable.id, { onDelete: "cascade" }),
    handoffMode: varchar("handoff_mode", { length: 32 }).notNull(),
    deepLinkUrl: text("deep_link_url"),
    response: text("response"),
    succeeded: integer("succeeded").notNull().default(0),
    handoffAt: timestamp("handoff_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_handoff_logs_user_idx").on(t.userId),
    index("doordash_handoff_logs_draft_idx").on(t.draftId),
    index("doordash_handoff_logs_handoff_idx").on(t.handoffAt),
    index("doordash_handoff_logs_updated_idx").on(t.updatedAt),
    index("doordash_handoff_logs_sync_idx").on(t.syncVersion),
    index("doordash_handoff_logs_deleted_idx").on(t.deletedAt),
    index("doordash_handoff_logs_status_idx").on(t.status),
    index("doordash_handoff_logs_source_idx").on(t.source),
  ],
);

// ─── Phase 11: Full DoorDash Ordering Center ───────────────────────────────

export const doordashMerchantsTable = pgTable(
  "doordash_merchants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    externalStoreId: varchar("external_store_id", { length: 128 }),
    name: text("name").notNull(),
    normalizedName: varchar("normalized_name", { length: 255 }).notNull(),
    vertical: varchar("vertical", { length: 32 }).notNull().default("restaurant"),
    websiteUrl: text("website_url"),
    deepLinkUrl: text("deep_link_url"),
    address: text("address"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_merchants_user_idx").on(t.userId),
    index("doordash_merchants_normalized_idx").on(t.normalizedName),
    index("doordash_merchants_vertical_idx").on(t.vertical),
    index("doordash_merchants_external_idx").on(t.externalStoreId),
    index("doordash_merchants_updated_idx").on(t.updatedAt),
    index("doordash_merchants_sync_idx").on(t.syncVersion),
    index("doordash_merchants_deleted_idx").on(t.deletedAt),
    index("doordash_merchants_status_idx").on(t.status),
    index("doordash_merchants_source_idx").on(t.source),
  ],
);

export const doordashMenuItemsTable = pgTable(
  "doordash_menu_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    merchantId: uuid("merchant_id")
      .notNull()
      .references(() => doordashMerchantsTable.id, { onDelete: "cascade" }),
    sku: varchar("sku", { length: 128 }),
    name: text("name").notNull(),
    normalizedName: varchar("normalized_name", { length: 255 }).notNull(),
    description: text("description"),
    priceCents: integer("price_cents"),
    available: integer("available").notNull().default(1),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_menu_items_user_idx").on(t.userId),
    index("doordash_menu_items_merchant_idx").on(t.merchantId),
    index("doordash_menu_items_normalized_idx").on(t.normalizedName),
    index("doordash_menu_items_sku_idx").on(t.sku),
    index("doordash_menu_items_updated_idx").on(t.updatedAt),
    index("doordash_menu_items_sync_idx").on(t.syncVersion),
    index("doordash_menu_items_deleted_idx").on(t.deletedAt),
    index("doordash_menu_items_status_idx").on(t.status),
    index("doordash_menu_items_source_idx").on(t.source),
  ],
);

export const doordashItemModifiersTable = pgTable(
  "doordash_item_modifiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    draftItemId: uuid("draft_item_id")
      .notNull()
      .references(() => doordashOrderDraftItemsTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    optionName: text("option_name"),
    quantity: doublePrecision("quantity").notNull().default(1),
    priceCents: integer("price_cents"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_item_modifiers_user_idx").on(t.userId),
    index("doordash_item_modifiers_draft_item_idx").on(t.draftItemId),
    index("doordash_item_modifiers_updated_idx").on(t.updatedAt),
    index("doordash_item_modifiers_sync_idx").on(t.syncVersion),
    index("doordash_item_modifiers_deleted_idx").on(t.deletedAt),
    index("doordash_item_modifiers_status_idx").on(t.status),
    index("doordash_item_modifiers_source_idx").on(t.source),
  ],
);

export const doordashDeliveryAddressesTable = pgTable(
  "doordash_delivery_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 64 }),
    recipientName: text("recipient_name"),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city"),
    region: varchar("region", { length: 64 }),
    postalCode: varchar("postal_code", { length: 32 }),
    country: varchar("country", { length: 8 }).notNull().default("US"),
    instructions: text("instructions"),
    isDefault: integer("is_default").notNull().default(0),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_delivery_addresses_user_idx").on(t.userId),
    index("doordash_delivery_addresses_default_idx").on(t.isDefault),
    index("doordash_delivery_addresses_updated_idx").on(t.updatedAt),
    index("doordash_delivery_addresses_sync_idx").on(t.syncVersion),
    index("doordash_delivery_addresses_deleted_idx").on(t.deletedAt),
    index("doordash_delivery_addresses_status_idx").on(t.status),
    index("doordash_delivery_addresses_source_idx").on(t.source),
  ],
);

export const doordashReorderTemplatesTable = pgTable(
  "doordash_reorder_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vertical: varchar("vertical", { length: 32 }).notNull().default("restaurant"),
    merchantId: uuid("merchant_id"),
    merchantName: text("merchant_name"),
    deliveryAddressId: uuid("delivery_address_id"),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_reorder_templates_user_idx").on(t.userId),
    index("doordash_reorder_templates_vertical_idx").on(t.vertical),
    index("doordash_reorder_templates_merchant_idx").on(t.merchantId),
    index("doordash_reorder_templates_updated_idx").on(t.updatedAt),
    index("doordash_reorder_templates_sync_idx").on(t.syncVersion),
    index("doordash_reorder_templates_deleted_idx").on(t.deletedAt),
    index("doordash_reorder_templates_status_idx").on(t.status),
    index("doordash_reorder_templates_source_idx").on(t.source),
  ],
);

export const doordashFavoriteMerchantsTable = pgTable(
  "doordash_favorite_merchants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    merchantId: uuid("merchant_id"),
    name: text("name").notNull(),
    vertical: varchar("vertical", { length: 32 }).notNull().default("restaurant"),
    deepLinkUrl: text("deep_link_url"),
    rank: integer("rank").notNull().default(0),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_favorite_merchants_user_idx").on(t.userId),
    index("doordash_favorite_merchants_vertical_idx").on(t.vertical),
    index("doordash_favorite_merchants_merchant_idx").on(t.merchantId),
    index("doordash_favorite_merchants_updated_idx").on(t.updatedAt),
    index("doordash_favorite_merchants_sync_idx").on(t.syncVersion),
    index("doordash_favorite_merchants_deleted_idx").on(t.deletedAt),
    index("doordash_favorite_merchants_status_idx").on(t.status),
    index("doordash_favorite_merchants_source_idx").on(t.source),
  ],
);

export const doordashOrderHistoryTable = pgTable(
  "doordash_order_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    draftId: uuid("draft_id"),
    merchantName: text("merchant_name"),
    vertical: varchar("vertical", { length: 32 }),
    totalCents: integer("total_cents"),
    externalOrderId: varchar("external_order_id", { length: 128 }),
    orderStatus: varchar("order_status", { length: 32 }).notNull().default("handed_off"),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("doordash_order_history_user_idx").on(t.userId),
    index("doordash_order_history_draft_idx").on(t.draftId),
    index("doordash_order_history_placed_idx").on(t.placedAt),
    index("doordash_order_history_vertical_idx").on(t.vertical),
    index("doordash_order_history_updated_idx").on(t.updatedAt),
    index("doordash_order_history_sync_idx").on(t.syncVersion),
    index("doordash_order_history_deleted_idx").on(t.deletedAt),
    index("doordash_order_history_status_idx").on(t.status),
    index("doordash_order_history_source_idx").on(t.source),
  ],
);

export const insertDoorDashMerchantSchema = createInsertSchema(doordashMerchantsTable);
export const selectDoorDashMerchantSchema = createSelectSchema(doordashMerchantsTable);
export type DoorDashMerchant = typeof doordashMerchantsTable.$inferSelect;
export type InsertDoorDashMerchant = typeof doordashMerchantsTable.$inferInsert;

export const insertDoorDashMenuItemSchema = createInsertSchema(doordashMenuItemsTable);
export const selectDoorDashMenuItemSchema = createSelectSchema(doordashMenuItemsTable);
export type DoorDashMenuItem = typeof doordashMenuItemsTable.$inferSelect;
export type InsertDoorDashMenuItem = typeof doordashMenuItemsTable.$inferInsert;

export const insertDoorDashItemModifierSchema = createInsertSchema(doordashItemModifiersTable);
export const selectDoorDashItemModifierSchema = createSelectSchema(doordashItemModifiersTable);
export type DoorDashItemModifier = typeof doordashItemModifiersTable.$inferSelect;
export type InsertDoorDashItemModifier = typeof doordashItemModifiersTable.$inferInsert;

export const insertDoorDashDeliveryAddressSchema = createInsertSchema(doordashDeliveryAddressesTable);
export const selectDoorDashDeliveryAddressSchema = createSelectSchema(doordashDeliveryAddressesTable);
export type DoorDashDeliveryAddress = typeof doordashDeliveryAddressesTable.$inferSelect;
export type InsertDoorDashDeliveryAddress = typeof doordashDeliveryAddressesTable.$inferInsert;

export const insertDoorDashReorderTemplateSchema = createInsertSchema(doordashReorderTemplatesTable);
export const selectDoorDashReorderTemplateSchema = createSelectSchema(doordashReorderTemplatesTable);
export type DoorDashReorderTemplate = typeof doordashReorderTemplatesTable.$inferSelect;
export type InsertDoorDashReorderTemplate = typeof doordashReorderTemplatesTable.$inferInsert;

export const insertDoorDashFavoriteMerchantSchema = createInsertSchema(doordashFavoriteMerchantsTable);
export const selectDoorDashFavoriteMerchantSchema = createSelectSchema(doordashFavoriteMerchantsTable);
export type DoorDashFavoriteMerchant = typeof doordashFavoriteMerchantsTable.$inferSelect;
export type InsertDoorDashFavoriteMerchant = typeof doordashFavoriteMerchantsTable.$inferInsert;

export const insertDoorDashOrderHistorySchema = createInsertSchema(doordashOrderHistoryTable);
export const selectDoorDashOrderHistorySchema = createSelectSchema(doordashOrderHistoryTable);
export type DoorDashOrderHistory = typeof doordashOrderHistoryTable.$inferSelect;
export type InsertDoorDashOrderHistory = typeof doordashOrderHistoryTable.$inferInsert;

export const insertDoorDashConnectionSchema = createInsertSchema(doordashConnectionsTable);
export const selectDoorDashConnectionSchema = createSelectSchema(doordashConnectionsTable);
export type DoorDashConnection = typeof doordashConnectionsTable.$inferSelect;
export type InsertDoorDashConnection = typeof doordashConnectionsTable.$inferInsert;

export const insertDoorDashPreferenceSchema = createInsertSchema(doordashPreferencesTable);
export const selectDoorDashPreferenceSchema = createSelectSchema(doordashPreferencesTable);
export type DoorDashPreference = typeof doordashPreferencesTable.$inferSelect;
export type InsertDoorDashPreference = typeof doordashPreferencesTable.$inferInsert;

export const insertDoorDashStorePreferenceSchema = createInsertSchema(doordashStorePreferencesTable);
export const selectDoorDashStorePreferenceSchema = createSelectSchema(doordashStorePreferencesTable);
export type DoorDashStorePreference = typeof doordashStorePreferencesTable.$inferSelect;
export type InsertDoorDashStorePreference = typeof doordashStorePreferencesTable.$inferInsert;

export const insertDoorDashOrderDraftSchema = createInsertSchema(doordashOrderDraftsTable);
export const selectDoorDashOrderDraftSchema = createSelectSchema(doordashOrderDraftsTable);
export type DoorDashOrderDraft = typeof doordashOrderDraftsTable.$inferSelect;
export type InsertDoorDashOrderDraft = typeof doordashOrderDraftsTable.$inferInsert;

export const insertDoorDashOrderDraftItemSchema = createInsertSchema(doordashOrderDraftItemsTable);
export const selectDoorDashOrderDraftItemSchema = createSelectSchema(doordashOrderDraftItemsTable);
export type DoorDashOrderDraftItem = typeof doordashOrderDraftItemsTable.$inferSelect;
export type InsertDoorDashOrderDraftItem = typeof doordashOrderDraftItemsTable.$inferInsert;

export const insertDoorDashItemMatchSchema = createInsertSchema(doordashItemMatchesTable);
export const selectDoorDashItemMatchSchema = createSelectSchema(doordashItemMatchesTable);
export type DoorDashItemMatch = typeof doordashItemMatchesTable.$inferSelect;
export type InsertDoorDashItemMatch = typeof doordashItemMatchesTable.$inferInsert;

export const insertDoorDashHandoffLogSchema = createInsertSchema(doordashHandoffLogsTable);
export const selectDoorDashHandoffLogSchema = createSelectSchema(doordashHandoffLogsTable);
export type DoorDashHandoffLog = typeof doordashHandoffLogsTable.$inferSelect;
export type InsertDoorDashHandoffLog = typeof doordashHandoffLogsTable.$inferInsert;
