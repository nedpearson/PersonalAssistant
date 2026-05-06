import {
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { syncCols } from "./_common";
import { usersTable } from "./users";

export const searchIndexTable = pgTable(
  "search_index",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    objectType: varchar("object_type", { length: 64 }).notNull(),
    objectId: uuid("object_id").notNull(),
    title: text("title"),
    body: text("body"),
    keywords: text("keywords"),
    ...syncCols,
  },
  (t) => [
    uniqueIndex("search_index_object_unique").on(t.objectType, t.objectId),
    index("search_index_user_idx").on(t.userId),
    index("search_index_object_idx").on(t.objectType, t.objectId),
    index("search_index_updated_idx").on(t.updatedAt),
    index("search_index_sync_idx").on(t.syncVersion),
    index("search_index_status_idx").on(t.status),
    index("search_index_source_idx").on(t.source),
  ],
);

export const insertSearchIndexSchema = createInsertSchema(searchIndexTable);
export const selectSearchIndexSchema = createSelectSchema(searchIndexTable);
export type SearchIndex = typeof searchIndexTable.$inferSelect;
export type InsertSearchIndex = typeof searchIndexTable.$inferInsert;
