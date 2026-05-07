import { index, jsonb, pgTable, text, uuid, varchar } from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const notesTable = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    title: text("title"),
    body: text("body").notNull(),
    type: varchar("type", { length: 32 }).notNull().default("text"),
    tags: jsonb("tags").$type<string[]>(),
    category: varchar("category", { length: 64 }),
    pinned: varchar("pinned", { length: 8 }).notNull().default("false"),
    linkedObjectType: varchar("linked_object_type", { length: 50 }),
    linkedObjectId: varchar("linked_object_id", { length: 255 }),
    convertedToTaskId: uuid("converted_to_task_id"),
    eventSuggestion: jsonb("event_suggestion").$type<{
      title: string | null;
      startsAt: string | null;
      endsAt: string | null;
      location: string | null;
      audience: "personal" | "family" | null;
      durationMinutes: number | null;
      confidence: number;
    } | null>(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("notes_user_idx").on(t.userId),
    index("notes_category_idx").on(t.category),
    index("notes_updated_idx").on(t.updatedAt),
    index("notes_sync_idx").on(t.syncVersion),
    index("notes_deleted_idx").on(t.deletedAt),
    index("notes_status_idx").on(t.status),
    index("notes_source_idx").on(t.source),
    index("notes_type_idx").on(t.type),
    index("notes_pinned_idx").on(t.pinned),
    index("notes_linked_idx").on(t.linkedObjectType, t.linkedObjectId),
  ],
);

export const insertNoteSchema = createInsertSchema(notesTable);
export const selectNoteSchema = createSelectSchema(notesTable);
export type Note = typeof notesTable.$inferSelect;
export type InsertNote = typeof notesTable.$inferInsert;
