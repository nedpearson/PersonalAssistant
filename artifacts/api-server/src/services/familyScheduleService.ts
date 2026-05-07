/**
 * Build "upcoming events grouped by family member" for the family page.
 * Single window query → groups in memory (kept small by `perMember` cap).
 */
import { db, calendarEventsTable, calendarsTable, familyMembersTable } from "@workspace/db";
import type { FamilyMember } from "@workspace/db";
import { and, asc, eq, gte, isNull, lte, isNotNull } from "drizzle-orm";
import { listFamilyMembers } from "./familyService";

export interface FamilyScheduleEventItem {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  location: string | null;
  calendarName: string | null;
  calendarColor: string | null;
}

export interface FamilyScheduleEntry {
  member: FamilyMember;
  events: FamilyScheduleEventItem[];
}

export interface FamilyScheduleResult {
  from: Date;
  to: Date;
  entries: FamilyScheduleEntry[];
}

export async function getFamilySchedule(
  userId: string,
  opts: { days?: number; perMember?: number } = {},
): Promise<FamilyScheduleResult> {
  const days = Math.min(Math.max(opts.days ?? 14, 1), 60);
  const perMember = Math.min(Math.max(opts.perMember ?? 3, 1), 10);
  const from = new Date();
  const to = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);

  const members = await listFamilyMembers(userId);
  if (!members.length) {
    return { from, to, entries: [] };
  }

  const rows = await db
    .select({
      id: calendarEventsTable.id,
      title: calendarEventsTable.title,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      allDay: calendarEventsTable.allDay,
      location: calendarEventsTable.location,
      familyMemberId: calendarEventsTable.familyMemberId,
      calendarName: calendarsTable.name,
      calendarColor: calendarsTable.color,
    })
    .from(calendarEventsTable)
    .innerJoin(calendarsTable, eq(calendarEventsTable.calendarId, calendarsTable.id))
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
        isNotNull(calendarEventsTable.familyMemberId),
        gte(calendarEventsTable.startsAt, from),
        lte(calendarEventsTable.startsAt, to),
      ),
    )
    .orderBy(asc(calendarEventsTable.startsAt));

  const byMember = new Map<string, FamilyScheduleEventItem[]>();
  for (const r of rows) {
    if (!r.familyMemberId) continue;
    const list = byMember.get(r.familyMemberId) ?? [];
    if (list.length >= perMember) continue;
    list.push({
      id: r.id,
      title: r.title,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      allDay: r.allDay,
      location: r.location,
      calendarName: r.calendarName,
      calendarColor: r.calendarColor,
    });
    byMember.set(r.familyMemberId, list);
  }

  const entries: FamilyScheduleEntry[] = members.map((m) => ({
    member: m,
    events: byMember.get(m.id) ?? [],
  }));

  return { from, to, entries };
}
