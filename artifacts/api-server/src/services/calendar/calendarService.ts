/**
 * Local CRUD over `calendars`, `calendar_events`, and `calendar_attendees`.
 * Pulls + Google push are handled by `calendarSyncService`. This module is
 * the source of truth for what the app shows when offline / before sync.
 */
import { db } from "@workspace/db";
import {
  calendarsTable,
  calendarEventsTable,
  calendarAttendeesTable,
  familyMembersTable,
} from "@workspace/db/schema";
import { and, eq, gte, lte, isNull, asc } from "drizzle-orm";
import type { Source } from "@workspace/db";
import { normalizeLocation } from "./eventLocationService";
import { scheduleNotificationSilent } from "../notifications/notificationSchedulerService";
import { recordSyncEventSilent } from "../sync/syncEventService";
import { runCalendarImpactedPredictionsSilent } from "../predictive/predictiveAssistantService";

export interface CreateLocalEventInput {
  calendarId: string;
  title: string;
  description?: string | null;
  location?: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay?: boolean;
  familyMemberId?: string | null;
  providerEventId?: string | null;
  source?: Source;
}

export interface CreateCalendarInput {
  name: string;
  color?: string | null;
  timezone?: string;
  kind?: "personal" | "family" | "shared";
  provider?: string;
  providerCalendarId?: string | null;
  isPrimary?: boolean;
  source?: Source;
}

export async function getCalendarOwnedByUser(userId: string, calendarId: string) {
  const [row] = await db
    .select()
    .from(calendarsTable)
    .where(
      and(
        eq(calendarsTable.id, calendarId),
        eq(calendarsTable.userId, userId),
        isNull(calendarsTable.deletedAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getDefaultCalendar(userId: string, kind: "personal" | "family" = "personal") {
  // Prefer a primary Google calendar matching the kind, else any calendar of that
  // kind, else the first calendar we have.
  const rows = await db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.userId, userId), isNull(calendarsTable.deletedAt)))
    .orderBy(asc(calendarsTable.createdAt));
  if (!rows.length) return null;
  return (
    rows.find((r) => r.kind === kind && r.isPrimary) ??
    rows.find((r) => r.kind === kind) ??
    rows.find((r) => r.isPrimary) ??
    rows[0]
  );
}

export async function createCalendar(userId: string, input: CreateCalendarInput) {
  const [row] = await db
    .insert(calendarsTable)
    .values({
      userId,
      name: input.name,
      color: input.color ?? null,
      timezone: input.timezone ?? "UTC",
      kind: input.kind ?? "personal",
      provider: input.provider ?? "internal",
      providerCalendarId: input.providerCalendarId ?? null,
      isPrimary: input.isPrimary ?? false,
      source: input.source ?? "web",
    })
    .returning();
  return row;
}

export async function createLocalEvent(userId: string, input: CreateLocalEventInput) {
  const [row] = await db
    .insert(calendarEventsTable)
    .values({
      userId,
      calendarId: input.calendarId,
      title: input.title,
      description: input.description ?? null,
      location: normalizeLocation(input.location),
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      allDay: input.allDay ?? false,
      familyMemberId: input.familyMemberId ?? null,
      providerEventId: input.providerEventId ?? null,
      source: input.source ?? "web",
    })
    .returning();
  if (row) {
    recordSyncEventSilent({
      userId,
      objectType: "calendar_event",
      objectId: row.id,
      operation: "create",
      payload: {
        title: row.title,
        startsAt: row.startsAt.toISOString(),
        familyMemberId: row.familyMemberId,
      },
      source: row.source,
    });
    if (row.location && !row.allDay) {
      const leaveBy = new Date(row.startsAt.getTime() - 20 * 60 * 1000);
      if (leaveBy.getTime() > Date.now()) {
        scheduleNotificationSilent({
          userId,
          category: "leave_for_event",
          title: `Leave soon: ${row.title}`,
          body: `Heading to ${row.location} — leave by ${leaveBy.toLocaleTimeString()}`,
          scheduledFor: leaveBy,
          linkedObjectType: "calendar_event",
          linkedObjectId: row.id,
          deepLink: `lifeflow://calendar/${row.id}`,
          source: row.source,
        });
      }
    }
    scheduleNotificationSilent({
      userId,
      category: row.familyMemberId ? "kid_reminder" : "calendar_reminder",
      title: row.title,
      body: row.location ?? null,
      scheduledFor: row.startsAt,
      linkedObjectType: "calendar_event_start",
      linkedObjectId: row.id,
      deepLink: `lifeflow://calendar/${row.id}`,
      source: row.source,
    });
    // Phase 20A: refresh conflict + lateness predictions after a new event lands.
    runCalendarImpactedPredictionsSilent(userId);
  }
  return row;
}

export async function setEventProviderId(eventId: string, providerEventId: string) {
  await db
    .update(calendarEventsTable)
    .set({ providerEventId, updatedAt: new Date() })
    .where(eq(calendarEventsTable.id, eventId));
}

export async function getEventOwnedByUser(userId: string, eventId: string) {
  const [event] = await db
    .select({
      id: calendarEventsTable.id,
      calendarId: calendarEventsTable.calendarId,
      title: calendarEventsTable.title,
      description: calendarEventsTable.description,
      location: calendarEventsTable.location,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      allDay: calendarEventsTable.allDay,
      providerEventId: calendarEventsTable.providerEventId,
      familyMemberId: calendarEventsTable.familyMemberId,
      calendarName: calendarsTable.name,
      calendarColor: calendarsTable.color,
      calendarKind: calendarsTable.kind,
      calendarTimezone: calendarsTable.timezone,
      calendarProvider: calendarsTable.provider,
      calendarProviderId: calendarsTable.providerCalendarId,
    })
    .from(calendarEventsTable)
    .innerJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
    .where(
      and(
        eq(calendarEventsTable.id, eventId),
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
      ),
    )
    .limit(1);
  if (!event) return null;

  const attendees = await db
    .select({
      id: calendarAttendeesTable.id,
      email: calendarAttendeesTable.email,
      displayName: calendarAttendeesTable.displayName,
      response: calendarAttendeesTable.response,
      isOrganizer: calendarAttendeesTable.isOrganizer,
    })
    .from(calendarAttendeesTable)
    .where(
      and(
        eq(calendarAttendeesTable.eventId, eventId),
        isNull(calendarAttendeesTable.deletedAt),
      ),
    );

  let familyMember: { id: string; name: string } | null = null;
  if (event.familyMemberId) {
    const [m] = await db
      .select({ id: familyMembersTable.id, name: familyMembersTable.name })
      .from(familyMembersTable)
      .where(eq(familyMembersTable.id, event.familyMemberId))
      .limit(1);
    familyMember = m ?? null;
  }

  return { ...event, attendees, familyMember };
}

export async function addAttendeeToEvent(
  userId: string,
  eventId: string,
  data: { email: string; displayName?: string | null; isOrganizer?: boolean; source?: Source },
) {
  const [row] = await db
    .insert(calendarAttendeesTable)
    .values({
      userId,
      eventId,
      email: data.email.toLowerCase(),
      displayName: data.displayName ?? null,
      response: "pending",
      isOrganizer: data.isOrganizer ?? false,
      source: data.source ?? "web",
    })
    .onConflictDoUpdate({
      target: [calendarAttendeesTable.eventId, calendarAttendeesTable.email],
      set: {
        displayName: data.displayName ?? null,
        isOrganizer: data.isOrganizer ?? false,
        updatedAt: new Date(),
      },
    })
    .returning();
  return row;
}

export async function listAttendees(eventId: string) {
  return db
    .select()
    .from(calendarAttendeesTable)
    .where(
      and(
        eq(calendarAttendeesTable.eventId, eventId),
        isNull(calendarAttendeesTable.deletedAt),
      ),
    );
}

export async function listEventsForUser(userId: string, from?: Date, to?: Date) {
  const conditions = [
    eq(calendarEventsTable.userId, userId),
    isNull(calendarEventsTable.deletedAt),
  ];
  if (from) conditions.push(gte(calendarEventsTable.startsAt, from));
  if (to) conditions.push(lte(calendarEventsTable.startsAt, to));
  return db
    .select({
      id: calendarEventsTable.id,
      calendarId: calendarEventsTable.calendarId,
      title: calendarEventsTable.title,
      description: calendarEventsTable.description,
      location: calendarEventsTable.location,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      allDay: calendarEventsTable.allDay,
      recurrenceRule: calendarEventsTable.recurrenceRule,
      providerEventId: calendarEventsTable.providerEventId,
      familyMemberId: calendarEventsTable.familyMemberId,
      calendarName: calendarsTable.name,
      calendarColor: calendarsTable.color,
      calendarKind: calendarsTable.kind,
    })
    .from(calendarEventsTable)
    .innerJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
    .where(and(...conditions))
    .orderBy(asc(calendarEventsTable.startsAt));
}

import { sql, ne } from "drizzle-orm";

export async function findEventByTitle(userId: string, title: string, fromDate?: Date) {
  const norm = title.trim().toLowerCase();
  if (!norm) return [];
  const conditions = [
    eq(calendarEventsTable.userId, userId),
    isNull(calendarEventsTable.deletedAt),
    sql`lower(${calendarEventsTable.title}) like ${`%${norm}%`}`,
  ];
  if (fromDate) conditions.push(gte(calendarEventsTable.startsAt, fromDate));
  const rows = await db
    .select()
    .from(calendarEventsTable)
    .where(and(...conditions))
    .orderBy(asc(calendarEventsTable.startsAt))
    .limit(5);
  return rows;
}

export async function rescheduleEvent(
  userId: string,
  eventId: string,
  newStart: Date,
  newEnd?: Date,
) {
  const [existing] = await db
    .select()
    .from(calendarEventsTable)
    .where(
      and(
        eq(calendarEventsTable.id, eventId),
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
      ),
    )
    .limit(1);
  if (!existing) return null;

  const durationMs = existing.endsAt
    ? existing.endsAt.getTime() - existing.startsAt.getTime()
    : 60 * 60 * 1000;
  const finalEnd = newEnd ?? new Date(newStart.getTime() + durationMs);

  const [updated] = await db
    .update(calendarEventsTable)
    .set({
      startsAt: newStart,
      endsAt: finalEnd,
      updatedAt: new Date(),
      syncVersion: sql`${calendarEventsTable.syncVersion} + 1`,
    })
    .where(eq(calendarEventsTable.id, eventId))
    .returning();
  return updated ?? null;
}

export async function cancelEvent(userId: string, eventId: string) {
  const [updated] = await db
    .update(calendarEventsTable)
    .set({
      status: "cancelled",
      deletedAt: new Date(),
      updatedAt: new Date(),
      syncVersion: sql`${calendarEventsTable.syncVersion} + 1`,
    })
    .where(
      and(
        eq(calendarEventsTable.id, eventId),
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
      ),
    )
    .returning();
  return updated ?? null;
}
