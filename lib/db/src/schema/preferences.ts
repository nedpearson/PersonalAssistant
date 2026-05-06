import {
  index,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const userPreferencesTable = pgTable(
  "user_preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    namespace: varchar("namespace", { length: 64 }).notNull(),
    key: varchar("key", { length: 96 }).notNull(),
    value: jsonb("value").$type<unknown>(),
    valueText: text("value_text"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    uniqueIndex("user_preferences_unique").on(t.userId, t.namespace, t.key),
    index("user_preferences_user_idx").on(t.userId),
    index("user_preferences_namespace_idx").on(t.namespace),
    index("user_preferences_updated_idx").on(t.updatedAt),
    index("user_preferences_sync_idx").on(t.syncVersion),
    index("user_preferences_deleted_idx").on(t.deletedAt),
    index("user_preferences_status_idx").on(t.status),
    index("user_preferences_source_idx").on(t.source),
  ],
);

export const insertUserPreferenceSchema = createInsertSchema(userPreferencesTable);
export const selectUserPreferenceSchema = createSelectSchema(userPreferencesTable);
export type UserPreference = typeof userPreferencesTable.$inferSelect;
export type InsertUserPreference = typeof userPreferencesTable.$inferInsert;
