import {
  pgTable,
  uuid,
  varchar,
  text,
  doublePrecision,
  integer,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { syncCols, softDeleteCol } from "./_common";
import { usersTable } from "./users";

/** Saved navigation locations (address book for navigation, separate from DoorDash). */
export const savedLocationsTable = pgTable(
  "saved_locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    label: varchar("label", { length: 128 }).notNull(),
    address: text("address").notNull(),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    category: varchar("category", { length: 32 }),
    isFavorite: integer("is_favorite").notNull().default(0),
    notes: text("notes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [index("saved_locations_user_idx").on(t.userId)],
);

/** Aliases like "school" / "Jack's practice" → resolves to a saved location or
 * a free-form address. Kept separate from saved_locations so an alias can also
 * point at a family-pickup or arbitrary address. */
export const locationAliasesTable = pgTable(
  "location_aliases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    alias: varchar("alias", { length: 128 }).notNull(),
    aliasNormalized: varchar("alias_normalized", { length: 128 }).notNull(),
    savedLocationId: uuid("saved_location_id"),
    address: text("address"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("location_aliases_user_idx").on(t.userId),
    uniqueIndex("location_aliases_user_alias_uq").on(t.userId, t.aliasNormalized),
  ],
);

/** Per-user navigation preferences (preferred provider + fallback chain). */
export const navigationPreferencesTable = pgTable(
  "navigation_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    preferredProvider: varchar("preferred_provider", { length: 32 })
      .notNull()
      .default("waze"),
    fallbackProvider: varchar("fallback_provider", { length: 32 })
      .notNull()
      .default("google_maps"),
    travelMode: varchar("travel_mode", { length: 32 }).notNull().default("driving"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [uniqueIndex("navigation_preferences_user_uq").on(t.userId)],
);

/** History of resolved navigation requests (audit + recents). */
export const navigationHistoryTable = pgTable(
  "navigation_history",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    destinationLabel: varchar("destination_label", { length: 255 }),
    address: text("address"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    provider: varchar("provider", { length: 32 }).notNull(),
    deepLinkUrl: text("deep_link_url").notNull(),
    resolvedFrom: varchar("resolved_from", { length: 32 }),
    sourceObjectType: varchar("source_object_type", { length: 32 }),
    sourceObjectId: uuid("source_object_id"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [index("navigation_history_user_idx").on(t.userId)],
);

/** Append-only log of every external handoff (parallel to doordash_handoff_logs). */
export const routeHandoffLogsTable = pgTable(
  "route_handoff_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    deepLinkUrl: text("deep_link_url").notNull(),
    succeeded: integer("succeeded").notNull().default(1),
    errorMessage: text("error_message"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [index("route_handoff_logs_user_idx").on(t.userId)],
);

export type SavedLocation = typeof savedLocationsTable.$inferSelect;
export type LocationAlias = typeof locationAliasesTable.$inferSelect;
export type NavigationPreference = typeof navigationPreferencesTable.$inferSelect;
export type NavigationHistoryEntry = typeof navigationHistoryTable.$inferSelect;
export type RouteHandoffLog = typeof routeHandoffLogsTable.$inferSelect;
