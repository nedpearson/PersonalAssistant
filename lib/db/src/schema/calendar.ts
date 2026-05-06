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

export const calendarsTable = pgTable(
  "calendars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: varchar("color", { length: 16 }),
    timezone: varchar("timezone", { length: 64 }).notNull().default("UTC"),
    provider: varchar("provider", { length: 32 }).notNull().default("internal"),
    providerCalendarId: varchar("provider_calendar_id", { length: 255 }),
    isPrimary: boolean("is_primary").notNull().default(false),
    /** "personal" | "family" | "shared" — controls UI grouping and default attendees. */
    kind: varchar("kind", { length: 16 }).notNull().default("personal"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("calendars_user_idx").on(t.userId),
    index("calendars_provider_idx").on(t.provider, t.providerCalendarId),
    index("calendars_updated_idx").on(t.updatedAt),
    index("calendars_sync_idx").on(t.syncVersion),
    index("calendars_deleted_idx").on(t.deletedAt),
    index("calendars_status_idx").on(t.status),
    index("calendars_source_idx").on(t.source),
    unique("calendars_user_provider_cal_uniq").on(t.userId, t.providerCalendarId),
  ],
);

export const calendarEventsTable = pgTable(
  "calendar_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    calendarId: uuid("calendar_id")
      .notNull()
      .references(() => calendarsTable.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    location: text("location"),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    allDay: boolean("all_day").notNull().default(false),
    recurrenceRule: text("recurrence_rule"),
    providerEventId: varchar("provider_event_id", { length: 255 }),
    /** Optional link to a family member (the event "belongs to" them, e.g. Jack's soccer). */
    familyMemberId: uuid("family_member_id"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("calendar_events_user_idx").on(t.userId),
    index("calendar_events_calendar_idx").on(t.calendarId),
    index("calendar_events_family_idx").on(t.familyMemberId),
    index("calendar_events_starts_idx").on(t.startsAt),
    index("calendar_events_updated_idx").on(t.updatedAt),
    index("calendar_events_sync_idx").on(t.syncVersion),
    index("calendar_events_deleted_idx").on(t.deletedAt),
    index("calendar_events_status_idx").on(t.status),
    index("calendar_events_source_idx").on(t.source),
    unique("calendar_events_cal_provider_uniq").on(t.calendarId, t.providerEventId),
  ],
);

export const calendarAttendeesTable = pgTable(
  "calendar_attendees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => calendarEventsTable.id, { onDelete: "cascade" }),
    email: varchar("email", { length: 320 }).notNull(),
    displayName: text("display_name"),
    response: varchar("response", { length: 16 }).notNull().default("pending"),
    isOrganizer: boolean("is_organizer").notNull().default(false),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("calendar_attendees_user_idx").on(t.userId),
    index("calendar_attendees_event_idx").on(t.eventId),
    index("calendar_attendees_email_idx").on(t.email),
    index("calendar_attendees_updated_idx").on(t.updatedAt),
    index("calendar_attendees_sync_idx").on(t.syncVersion),
    index("calendar_attendees_deleted_idx").on(t.deletedAt),
    index("calendar_attendees_status_idx").on(t.status),
    index("calendar_attendees_source_idx").on(t.source),
    unique("calendar_attendees_event_email_uniq").on(t.eventId, t.email),
  ],
);

export const sharedCalendarsTable = pgTable(
  "shared_calendars",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    calendarId: uuid("calendar_id")
      .notNull()
      .references(() => calendarsTable.id, { onDelete: "cascade" }),
    sharedWithUserId: uuid("shared_with_user_id").references(() => usersTable.id, {
      onDelete: "cascade",
    }),
    sharedWithEmail: varchar("shared_with_email", { length: 320 }),
    permission: varchar("permission", { length: 16 }).notNull().default("read"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("shared_calendars_user_idx").on(t.userId),
    index("shared_calendars_calendar_idx").on(t.calendarId),
    index("shared_calendars_target_user_idx").on(t.sharedWithUserId),
    index("shared_calendars_updated_idx").on(t.updatedAt),
    index("shared_calendars_sync_idx").on(t.syncVersion),
    index("shared_calendars_deleted_idx").on(t.deletedAt),
    index("shared_calendars_status_idx").on(t.status),
    index("shared_calendars_source_idx").on(t.source),
  ],
);

export const insertCalendarSchema = createInsertSchema(calendarsTable);
export const selectCalendarSchema = createSelectSchema(calendarsTable);
export type Calendar = typeof calendarsTable.$inferSelect;
export type InsertCalendar = typeof calendarsTable.$inferInsert;

export const insertCalendarEventSchema = createInsertSchema(calendarEventsTable);
export const selectCalendarEventSchema = createSelectSchema(calendarEventsTable);
export type CalendarEvent = typeof calendarEventsTable.$inferSelect;
export type InsertCalendarEvent = typeof calendarEventsTable.$inferInsert;

export const insertCalendarAttendeeSchema = createInsertSchema(calendarAttendeesTable);
export const selectCalendarAttendeeSchema = createSelectSchema(calendarAttendeesTable);
export type CalendarAttendee = typeof calendarAttendeesTable.$inferSelect;
export type InsertCalendarAttendee = typeof calendarAttendeesTable.$inferInsert;

export const insertSharedCalendarSchema = createInsertSchema(sharedCalendarsTable);
export const selectSharedCalendarSchema = createSelectSchema(sharedCalendarsTable);
export type SharedCalendar = typeof sharedCalendarsTable.$inferSelect;
export type InsertSharedCalendar = typeof sharedCalendarsTable.$inferInsert;
