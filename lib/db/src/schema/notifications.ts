import {
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const notificationsTable = pgTable(
  "notifications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body"),
    category: varchar("category", { length: 64 }),
    linkedObjectType: varchar("linked_object_type", { length: 64 }),
    linkedObjectId: uuid("linked_object_id"),
    deepLink: text("deep_link"),
    readAt: timestamp("read_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("notifications_user_idx").on(t.userId),
    index("notifications_category_idx").on(t.category),
    index("notifications_linked_idx").on(t.linkedObjectType, t.linkedObjectId),
    index("notifications_sent_idx").on(t.sentAt),
    index("notifications_updated_idx").on(t.updatedAt),
    index("notifications_sync_idx").on(t.syncVersion),
    index("notifications_deleted_idx").on(t.deletedAt),
    index("notifications_status_idx").on(t.status),
    index("notifications_source_idx").on(t.source),
  ],
);

export const insertNotificationSchema = createInsertSchema(notificationsTable);
export const selectNotificationSchema = createSelectSchema(notificationsTable);
export type Notification = typeof notificationsTable.$inferSelect;
export type InsertNotification = typeof notificationsTable.$inferInsert;
