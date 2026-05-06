import { index, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const devicesTable = pgTable(
  "devices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    platform: varchar("platform", { length: 32 }).notNull(),
    name: text("name"),
    pushToken: text("push_token"),
    appVersion: varchar("app_version", { length: 32 }),
    osVersion: varchar("os_version", { length: 64 }),
    lastActiveAt: timestamp("last_active_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("devices_user_idx").on(t.userId),
    index("devices_updated_idx").on(t.updatedAt),
    index("devices_sync_idx").on(t.syncVersion),
    index("devices_deleted_idx").on(t.deletedAt),
    index("devices_status_idx").on(t.status),
    index("devices_source_idx").on(t.source),
    index("devices_platform_idx").on(t.platform),
  ],
);

export const insertDeviceSchema = createInsertSchema(devicesTable);
export const selectDeviceSchema = createSelectSchema(devicesTable);
export type Device = typeof devicesTable.$inferSelect;
export type InsertDevice = typeof devicesTable.$inferInsert;
