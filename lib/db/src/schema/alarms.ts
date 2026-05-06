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
import { syncCols, softDeleteCol } from "./_common";
import { usersTable } from "./users";
import { remindersTable } from "./tasks";

export const alarmsTable = pgTable(
  "alarms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    triggerAt: timestamp("trigger_at", { withTimezone: true }).notNull(),
    /** Optional recurrence: { weekdays: number[1-7], timeOfDay: "HH:MM", timezone: "America/Chicago" } */
    repeat: jsonb("repeat").$type<{
      weekdays?: number[];
      timeOfDay?: string;
      timezone?: string;
    }>(),
    enabled: boolean("enabled").notNull().default(true),
    sound: varchar("sound", { length: 64 }),
    snoozeMinutes: integer("snooze_minutes").notNull().default(9),
    /** OS-side notification id (e.g. UNNotificationRequest.identifier or AlarmKit alarm id) */
    nativeId: varchar("native_id", { length: 128 }),
    nativeKind: varchar("native_kind", { length: 16 }), // "alarmkit" | "notification" | null
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("alarms_user_idx").on(t.userId),
    index("alarms_trigger_idx").on(t.triggerAt),
    index("alarms_enabled_idx").on(t.enabled),
    index("alarms_status_idx").on(t.status),
    index("alarms_sync_idx").on(t.syncVersion),
    index("alarms_deleted_idx").on(t.deletedAt),
  ],
);

export const timersTable = pgTable(
  "timers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    label: text("label"),
    durationSeconds: integer("duration_seconds").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** "running" | "paused" | "completed" | "canceled" — stored in syncCols.status */
    nativeId: varchar("native_id", { length: 128 }),
    nativeKind: varchar("native_kind", { length: 16 }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("timers_user_idx").on(t.userId),
    index("timers_expires_idx").on(t.expiresAt),
    index("timers_status_idx").on(t.status),
    index("timers_sync_idx").on(t.syncVersion),
    index("timers_deleted_idx").on(t.deletedAt),
  ],
);

export const reminderDeliveriesTable = pgTable(
  "reminder_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    reminderId: uuid("reminder_id")
      .notNull()
      .references(() => remindersTable.id, { onDelete: "cascade" }),
    /** "local_notification" | "push" | "apple_reminder" | "email" | "sms" */
    channel: varchar("channel", { length: 32 }).notNull(),
    /** Provider-side identifier (e.g. UNNotificationRequest.identifier, EKReminder calendarItemIdentifier) */
    providerId: varchar("provider_id", { length: 255 }),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    /** "scheduled" | "delivered" | "failed" | "canceled" — also tracked in syncCols.status */
    failureReason: text("failure_reason"),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("reminder_deliveries_user_idx").on(t.userId),
    index("reminder_deliveries_reminder_idx").on(t.reminderId),
    index("reminder_deliveries_channel_idx").on(t.channel),
    index("reminder_deliveries_scheduled_idx").on(t.scheduledFor),
    index("reminder_deliveries_status_idx").on(t.status),
    index("reminder_deliveries_sync_idx").on(t.syncVersion),
    index("reminder_deliveries_deleted_idx").on(t.deletedAt),
  ],
);

export const appleReminderMappingsTable = pgTable(
  "apple_reminder_mappings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    /** LifeFlow reminder this row mirrors */
    reminderId: uuid("reminder_id")
      .notNull()
      .references(() => remindersTable.id, { onDelete: "cascade" }),
    /** EKReminder.calendarItemIdentifier from EventKit */
    appleItemId: varchar("apple_item_id", { length: 255 }).notNull(),
    /** Source list ("Reminders", "LifeFlow", etc.) */
    listName: varchar("list_name", { length: 128 }),
    appleSyncedAt: timestamp("apple_synced_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("apple_reminder_mappings_user_idx").on(t.userId),
    index("apple_reminder_mappings_reminder_idx").on(t.reminderId),
    index("apple_reminder_mappings_apple_idx").on(t.appleItemId),
    index("apple_reminder_mappings_status_idx").on(t.status),
    index("apple_reminder_mappings_sync_idx").on(t.syncVersion),
    index("apple_reminder_mappings_deleted_idx").on(t.deletedAt),
  ],
);

export const insertAlarmSchema = createInsertSchema(alarmsTable);
export const selectAlarmSchema = createSelectSchema(alarmsTable);
export type Alarm = typeof alarmsTable.$inferSelect;
export type InsertAlarm = typeof alarmsTable.$inferInsert;

export const insertTimerSchema = createInsertSchema(timersTable);
export const selectTimerSchema = createSelectSchema(timersTable);
export type Timer = typeof timersTable.$inferSelect;
export type InsertTimer = typeof timersTable.$inferInsert;

export const insertReminderDeliverySchema = createInsertSchema(reminderDeliveriesTable);
export const selectReminderDeliverySchema = createSelectSchema(reminderDeliveriesTable);
export type ReminderDelivery = typeof reminderDeliveriesTable.$inferSelect;
export type InsertReminderDelivery = typeof reminderDeliveriesTable.$inferInsert;

export const insertAppleReminderMappingSchema = createInsertSchema(appleReminderMappingsTable);
export const selectAppleReminderMappingSchema = createSelectSchema(appleReminderMappingsTable);
export type AppleReminderMapping = typeof appleReminderMappingsTable.$inferSelect;
export type InsertAppleReminderMapping = typeof appleReminderMappingsTable.$inferInsert;
