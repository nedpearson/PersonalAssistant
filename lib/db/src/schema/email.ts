import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const emailThreadsTable = pgTable(
  "email_threads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    providerThreadId: varchar("provider_thread_id", { length: 255 }).notNull(),
    subject: text("subject"),
    snippet: text("snippet"),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    category: varchar("category", { length: 64 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("email_threads_user_idx").on(t.userId),
    index("email_threads_provider_idx").on(t.providerThreadId),
    index("email_threads_category_idx").on(t.category),
    index("email_threads_last_message_idx").on(t.lastMessageAt),
    index("email_threads_updated_idx").on(t.updatedAt),
    index("email_threads_sync_idx").on(t.syncVersion),
    index("email_threads_deleted_idx").on(t.deletedAt),
    index("email_threads_status_idx").on(t.status),
    index("email_threads_source_idx").on(t.source),
    unique("email_threads_user_provider_uniq").on(t.userId, t.providerThreadId),
  ],
);

export const emailMessagesTable = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => emailThreadsTable.id, { onDelete: "cascade" }),
    providerMessageId: varchar("provider_message_id", { length: 255 }).notNull(),
    providerThreadId: varchar("provider_thread_id", { length: 255 }).notNull(),
    from: text("from"),
    to: text("to"),
    subject: text("subject"),
    snippet: text("snippet"),
    bodyText: text("body_text"),
    labels: text("labels"),
    isRead: boolean("is_read").notNull().default(false),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("email_messages_user_idx").on(t.userId),
    index("email_messages_thread_idx").on(t.threadId),
    index("email_messages_provider_idx").on(t.providerMessageId),
    index("email_messages_received_idx").on(t.receivedAt),
    index("email_messages_read_idx").on(t.isRead),
    index("email_messages_updated_idx").on(t.updatedAt),
    index("email_messages_sync_idx").on(t.syncVersion),
    index("email_messages_deleted_idx").on(t.deletedAt),
    index("email_messages_status_idx").on(t.status),
    index("email_messages_source_idx").on(t.source),
    unique("email_messages_user_provider_uniq").on(t.userId, t.providerMessageId),
  ],
);

export const emailSummariesTable = pgTable(
  "email_summaries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => emailThreadsTable.id, { onDelete: "cascade" }),
    summary: text("summary").notNull(),
    aiModel: varchar("ai_model", { length: 64 }),
    importance: varchar("importance", { length: 16 }).notNull().default("normal"),
    summarizedAt: timestamp("summarized_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("email_summaries_user_idx").on(t.userId),
    index("email_summaries_thread_idx").on(t.threadId),
    index("email_summaries_importance_idx").on(t.importance),
    index("email_summaries_updated_idx").on(t.updatedAt),
    index("email_summaries_sync_idx").on(t.syncVersion),
    index("email_summaries_deleted_idx").on(t.deletedAt),
    index("email_summaries_status_idx").on(t.status),
    index("email_summaries_source_idx").on(t.source),
  ],
);

export const emailActionsTable = pgTable(
  "email_actions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    threadId: uuid("thread_id")
      .notNull()
      .references(() => emailThreadsTable.id, { onDelete: "cascade" }),
    actionType: varchar("action_type", { length: 32 }).notNull(),
    payload: text("payload"),
    executedAt: timestamp("executed_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("email_actions_user_idx").on(t.userId),
    index("email_actions_thread_idx").on(t.threadId),
    index("email_actions_type_idx").on(t.actionType),
    index("email_actions_updated_idx").on(t.updatedAt),
    index("email_actions_sync_idx").on(t.syncVersion),
    index("email_actions_deleted_idx").on(t.deletedAt),
    index("email_actions_status_idx").on(t.status),
    index("email_actions_source_idx").on(t.source),
  ],
);

export const insertEmailThreadSchema = createInsertSchema(emailThreadsTable);
export const selectEmailThreadSchema = createSelectSchema(emailThreadsTable);
export type EmailThread = typeof emailThreadsTable.$inferSelect;
export type InsertEmailThread = typeof emailThreadsTable.$inferInsert;

export const insertEmailMessageSchema = createInsertSchema(emailMessagesTable);
export const selectEmailMessageSchema = createSelectSchema(emailMessagesTable);
export type EmailMessage = typeof emailMessagesTable.$inferSelect;
export type InsertEmailMessage = typeof emailMessagesTable.$inferInsert;

export const insertEmailSummarySchema = createInsertSchema(emailSummariesTable);
export const selectEmailSummarySchema = createSelectSchema(emailSummariesTable);
export type EmailSummary = typeof emailSummariesTable.$inferSelect;
export type InsertEmailSummary = typeof emailSummariesTable.$inferInsert;

export const insertEmailActionSchema = createInsertSchema(emailActionsTable);
export const selectEmailActionSchema = createSelectSchema(emailActionsTable);
export type EmailAction = typeof emailActionsTable.$inferSelect;
export type InsertEmailAction = typeof emailActionsTable.$inferInsert;
