import { index, pgTable, text, uuid, varchar } from "drizzle-orm/pg-core";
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
    category: varchar("category", { length: 64 }),
    pinned: varchar("pinned", { length: 8 }).notNull().default("false"),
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
  ],
);

export const insertNoteSchema = createInsertSchema(notesTable);
export const selectNoteSchema = createSelectSchema(notesTable);
export type Note = typeof notesTable.$inferSelect;
export type InsertNote = typeof notesTable.$inferInsert;
