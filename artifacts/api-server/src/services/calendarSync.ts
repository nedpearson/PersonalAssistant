import {
  db,
  calendarsTable,
  calendarEventsTable,
  calendarAttendeesTable,
  familyMembersTable,
} from "@workspace/db";
import { eq, and, gte, lte } from "drizzle-orm";
import { listCalendars, listEvents } from "./googleCalendar";
import { assertConnectorOwner } from "./connectorOwnerGuard";

export async function syncCalendars(userId: string): Promise<{ calendarsUpserted: number; eventsUpserted: number }> {
  assertConnectorOwner(userId);
  const gcalCalendars = await listCalendars();

  let calendarsUpserted = 0;
  let eventsUpserted = 0;

  for (const gcal of gcalCalendars) {
    const [cal] = await db
      .insert(calendarsTable)
      .values({
        userId,
        name: gcal.summary,
        color: gcal.backgroundColor ?? null,
        timezone: gcal.timeZone ?? "UTC",
        provider: "google",
        providerCalendarId: gcal.id,
        isPrimary: gcal.primary ?? false,
        source: "google",
      })
      .onConflictDoUpdate({
        target: [calendarsTable.userId, calendarsTable.providerCalendarId],
        set: {
          name: gcal.summary,
          color: gcal.backgroundColor ?? null,
          timezone: gcal.timeZone ?? "UTC",
          isPrimary: gcal.primary ?? false,
          updatedAt: new Date(),
        },
      })
      .returning();

    calendarsUpserted++;

    const timeMin = new Date().toISOString();
    const timeMax = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString();
    const events = await listEvents(gcal.id, { timeMin, timeMax });

    for (const ev of events) {
      const startsAt = ev.start.dateTime
        ? new Date(ev.start.dateTime)
        : new Date(`${ev.start.date}T00:00:00Z`);
      const endsAt = ev.end.dateTime
        ? new Date(ev.end.dateTime)
        : new Date(`${ev.end.date}T00:00:00Z`);
      const allDay = !ev.start.dateTime;

      const [dbEvent] = await db
        .insert(calendarEventsTable)
        .values({
          userId,
          calendarId: cal.id,
          title: ev.summary ?? "(no title)",
          description: ev.description ?? null,
          location: ev.location ?? null,
          startsAt,
          endsAt,
          allDay,
          recurrenceRule: ev.recurrence?.[0] ?? null,
          providerEventId: ev.id,
          source: "google",
        })
        .onConflictDoUpdate({
          target: [calendarEventsTable.calendarId, calendarEventsTable.providerEventId],
          set: {
            title: ev.summary ?? "(no title)",
            description: ev.description ?? null,
            location: ev.location ?? null,
            startsAt,
            endsAt,
            allDay,
            recurrenceRule: ev.recurrence?.[0] ?? null,
            updatedAt: new Date(),
          },
        })
        .returning();

      eventsUpserted++;

      if (ev.attendees?.length) {
        for (const att of ev.attendees) {
          await db
            .insert(calendarAttendeesTable)
            .values({
              userId,
              eventId: dbEvent.id,
              email: att.email,
              displayName: att.displayName ?? null,
              response: att.responseStatus ?? "pending",
              isOrganizer: att.organizer ?? false,
              source: "google",
            })
            .onConflictDoUpdate({
              target: [calendarAttendeesTable.eventId, calendarAttendeesTable.email],
              set: {
                displayName: att.displayName ?? null,
                response: att.responseStatus ?? "pending",
                isOrganizer: att.organizer ?? false,
                updatedAt: new Date(),
              },
            });
        }
      }
    }
  }

  return { calendarsUpserted, eventsUpserted };
}

export async function getCalendarsForUser(userId: string) {
  return db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.userId, userId), eq(calendarsTable.provider, "google")));
}

export async function getEventsForUser(userId: string, from?: Date, to?: Date) {
  const conditions = [eq(calendarEventsTable.userId, userId)];
  if (from) conditions.push(gte(calendarEventsTable.startsAt, from));
  if (to) conditions.push(lte(calendarEventsTable.startsAt, to));

  const rows = await db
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
      familyMemberName: familyMembersTable.name,
    })
    .from(calendarEventsTable)
    .innerJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
    .leftJoin(familyMembersTable, eq(calendarEventsTable.familyMemberId, familyMembersTable.id))
    .where(and(...conditions))
    .orderBy(calendarEventsTable.startsAt);

  return rows.map((r) => {
    const { familyMemberName, ...rest } = r;
    const familyMember =
      r.familyMemberId && familyMemberName
        ? { id: r.familyMemberId, name: familyMemberName }
        : null;
    return {
      ...rest,
      familyMember,
      familyMembers: familyMember ? [familyMember] : [],
    };
  });
}
