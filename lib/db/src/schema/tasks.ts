import {
  boolean,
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

export const tasksTable = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    parentTaskId: uuid("parent_task_id"),
    title: text("title").notNull(),
    description: text("description"),
    notes: text("notes"),
    category: varchar("category", { length: 64 }),
    priority: integer("priority").notNull().default(0),
    dueAt: timestamp("due_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    isCompleted: boolean("is_completed").notNull().default(false),
    recurringRule: jsonb("recurring_rule").$type<Record<string, unknown>>(),
    linkedObjectType: varchar("linked_object_type", { length: 50 }),
    linkedObjectId: varchar("linked_object_id", { length: 255 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("tasks_user_idx").on(t.userId),
    index("tasks_parent_idx").on(t.parentTaskId),
    index("tasks_due_idx").on(t.dueAt),
    index("tasks_category_idx").on(t.category),
    index("tasks_updated_idx").on(t.updatedAt),
    index("tasks_sync_idx").on(t.syncVersion),
    index("tasks_deleted_idx").on(t.deletedAt),
    index("tasks_status_idx").on(t.status),
    index("tasks_source_idx").on(t.source),
    index("tasks_completed_idx").on(t.isCompleted),
    index("tasks_linked_idx").on(t.linkedObjectType, t.linkedObjectId),
  ],
);

export const remindersTable = pgTable(
  "reminders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    taskId: uuid("task_id").references(() => tasksTable.id, { onDelete: "cascade" }),
    linkedObjectType: varchar("linked_object_type", { length: 50 }),
    linkedObjectId: varchar("linked_object_id", { length: 255 }),
    title: text("title").notNull(),
    message: text("message"),
    remindAt: timestamp("remind_at", { withTimezone: true }).notNull(),
    repeatRule: text("repeat_rule"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    notificationSent: boolean("notification_sent").notNull().default(false),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("reminders_user_idx").on(t.userId),
    index("reminders_task_idx").on(t.taskId),
    index("reminders_remind_idx").on(t.remindAt),
    index("reminders_updated_idx").on(t.updatedAt),
    index("reminders_sync_idx").on(t.syncVersion),
    index("reminders_deleted_idx").on(t.deletedAt),
    index("reminders_status_idx").on(t.status),
    index("reminders_source_idx").on(t.source),
    index("reminders_linked_idx").on(t.linkedObjectType, t.linkedObjectId),
  ],
);

export const insertTaskSchema = createInsertSchema(tasksTable);
export const selectTaskSchema = createSelectSchema(tasksTable);
export type Task = typeof tasksTable.$inferSelect;
export type InsertTask = typeof tasksTable.$inferInsert;

export const insertReminderSchema = createInsertSchema(remindersTable);
export const selectReminderSchema = createSelectSchema(remindersTable);
export type Reminder = typeof remindersTable.$inferSelect;
export type InsertReminder = typeof remindersTable.$inferInsert;
