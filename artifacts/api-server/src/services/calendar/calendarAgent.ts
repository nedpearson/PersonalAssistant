/**
 * Top-level orchestrator for natural-language calendar requests coming from
 * Siri (or any voice surface). It owns the rules:
 *
 *   - Missing date/time   → AI Inbox  (status: needs_confirmation)
 *   - Attendee w/o email  → ask user  (status: needs_confirmation)
 *   - Complete details    → create local event + push to Google + invite
 *   - "create family calendar" → create a calendars row of kind=family
 *
 * The agent is intentionally pure of HTTP concerns — it returns a plain
 * `CalendarAgentResult` that the voice executor (or a route) maps into
 * its own response shape.
 */
import { db } from "@workspace/db";
import { calendarsTable, familyMembersTable } from "@workspace/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  createCalendar as createCalendarRow,
  createLocalEvent,
  addAttendeeToEvent,
  getDefaultCalendar,
  getCalendarOwnedByUser,
} from "./calendarService";
import { pushEventToGoogle } from "./calendarSyncService";
import {
  resolveAttendees,
  findFamilyMemberByName,
  type ResolvedAttendee,
} from "./attendeeResolverService";
import { normalizeLocation, isValidLocation } from "./eventLocationService";
import { getEventNavigation } from "./eventNavigationService";

export type AgentStatus =
  | "created"
  | "needs_datetime"
  | "needs_attendee_email"
  | "no_calendar"
  | "error";

export interface CalendarAgentResult {
  status: AgentStatus;
  /** Concise spoken reply suggestion. */
  spokenReply: string;
  eventId?: string;
  calendarId?: string;
  /** Family calendar id when status==="created" and the request created one. */
  familyCalendarId?: string;
  /** Resolved navigation links for the event, when applicable. */
  navigation?: { waze: string | null; googleMaps: string | null };
  /** Attendee resolution diagnostics for the caller / inbox. */
  attendees?: ResolvedAttendee[];
  /** When status==="needs_attendee_email", the display name to ask about. */
  needsEmailFor?: string;
  /** Google push outcome — pushed=false is non-fatal, surfaced for UI. */
  google?: { pushed: boolean; providerEventId: string | null; error: string | null };
  /** When status==="needs_datetime", the raw slots so the inbox can re-ask. */
  inboxPayload?: Record<string, unknown>;
}

export interface CreateEventSlots {
  title?: string | null;
  startsAt?: string | Date | null;
  endsAt?: string | Date | null;
  location?: string | null;
  description?: string | null;
  attendees?: string[] | null;
  /** Family member display name to link the event to ("Jack"). */
  familyMember?: string | null;
  /**
   * Family member UUIDs (UI multi-select). The first becomes the event's
   * primary `familyMemberId`; any with an email are auto-added as attendees.
   * Takes precedence over the singular `familyMember` slot.
   */
  familyMemberIds?: string[] | null;
  /** "family" forces use of (or creation of) a family calendar. */
  audience?: "family" | "personal" | null;
  /** Override the default calendar choice. */
  calendarId?: string | null;
  /** Pass-through duration hint when endsAt is missing (minutes). */
  durationMinutes?: number | null;
}

const DEFAULT_DURATION_MIN = 60;

function asDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Find or create a family calendar for the user. */
export async function ensureFamilyCalendar(userId: string) {
  const [existing] = await db
    .select()
    .from(calendarsTable)
    .where(
      and(
        eq(calendarsTable.userId, userId),
        eq(calendarsTable.kind, "family"),
        isNull(calendarsTable.deletedAt),
      ),
    )
    .limit(1);
  if (existing) return existing;
  return createCalendarRow(userId, {
    name: "Family",
    kind: "family",
    color: "#f97316",
    source: "web",
  });
}

/**
 * Create the event end-to-end. Persists locally, attaches attendees + family
 * member, then attempts a Google Calendar push (with `sendUpdates` so invites
 * actually go out).
 */
export async function createEventFromSlots(
  userId: string,
  slots: CreateEventSlots,
): Promise<CalendarAgentResult> {
  const title = slots.title?.trim();
  const startsAt = asDate(slots.startsAt);
  if (!title || !startsAt) {
    return {
      status: "needs_datetime",
      spokenReply: !title
        ? "What's the event for?"
        : "When should I schedule that?",
      inboxPayload: { ...slots, title: title ?? null, startsAt: slots.startsAt ?? null },
    };
  }

  const endsAt =
    asDate(slots.endsAt) ??
    new Date(startsAt.getTime() + (slots.durationMinutes ?? DEFAULT_DURATION_MIN) * 60_000);
  const location = normalizeLocation(slots.location);

  // Look up family members by ID first (UI multi-select); their names + any
  // email-bearing rows get folded into the attendee list before resolution.
  const familyIdsInput = (slots.familyMemberIds ?? [])
    .map((s) => (typeof s === "string" ? s.trim() : ""))
    .filter(Boolean);
  const familyIdsByOrder: string[] = [];
  for (const id of familyIdsInput) if (!familyIdsByOrder.includes(id)) familyIdsByOrder.push(id);
  const idMembers = familyIdsByOrder.length
    ? await db
        .select({
          id: familyMembersTable.id,
          name: familyMembersTable.name,
          email: familyMembersTable.email,
        })
        .from(familyMembersTable)
        .where(
          and(
            eq(familyMembersTable.userId, userId),
            inArray(familyMembersTable.id, familyIdsByOrder),
            isNull(familyMembersTable.deletedAt),
          ),
        )
    : [];
  const idMembersOrdered = familyIdsByOrder
    .map((id) => idMembers.find((m) => m.id === id))
    .filter((m): m is { id: string; name: string; email: string | null } => !!m);
  const idMemberAttendees = idMembersOrdered.filter((m) => !!m.email).map((m) => m.email as string);

  // Resolve attendees first — if any are family members without emails, pause.
  const attendeeRefs = [
    ...idMemberAttendees,
    ...((slots.attendees ?? [])
      .map((a) => (typeof a === "string" ? a.trim() : ""))
      .filter(Boolean)),
  ];
  const resolved = attendeeRefs.length ? await resolveAttendees(userId, attendeeRefs) : [];
  const needs = resolved.find((r) => r.kind === "needs_email");
  if (needs && needs.kind === "needs_email") {
    return {
      status: "needs_attendee_email",
      spokenReply: `What's ${needs.displayName}'s email so I can send the invite?`,
      attendees: resolved,
      needsEmailFor: needs.displayName,
      inboxPayload: { ...slots, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
    };
  }

  // Resolve calendar: explicit id > family calendar (when audience=family) > default.
  type CalendarRow = NonNullable<Awaited<ReturnType<typeof getCalendarOwnedByUser>>>;
  let calendar: CalendarRow | null = null;
  if (slots.calendarId) {
    calendar = await getCalendarOwnedByUser(userId, slots.calendarId);
  }
  if (!calendar && slots.audience === "family") {
    calendar = await ensureFamilyCalendar(userId);
  }
  if (!calendar) {
    const fallback = await getDefaultCalendar(userId, slots.audience === "family" ? "family" : "personal");
    calendar = fallback ?? null;
  }
  if (!calendar) {
    return {
      status: "no_calendar",
      spokenReply: "I couldn't find a calendar to add this to. Sync your Google Calendar first.",
    };
  }

  // Resolve family member link. UI multi-select takes precedence; fall back to
  // singular `familyMember` name slot from voice/agent calls.
  let familyMemberId: string | null = null;
  if (idMembersOrdered.length) {
    familyMemberId = idMembersOrdered[0].id;
  } else if (slots.familyMember) {
    const fm = await findFamilyMemberByName(userId, slots.familyMember);
    if (fm) familyMemberId = fm.id;
  }

  const event = await createLocalEvent(userId, {
    calendarId: calendar.id,
    title,
    description: slots.description ?? null,
    location,
    startsAt,
    endsAt,
    allDay: false,
    familyMemberId,
    source: "siri",
  });

  // Persist resolved attendees locally so the UI shows them immediately, even
  // if Google push fails.
  const attendeesForGoogle: Array<{ email: string; displayName: string | null }> = [];
  for (const r of resolved) {
    if (r.kind === "resolved") {
      await addAttendeeToEvent(userId, event.id, {
        email: r.email,
        displayName: r.displayName,
        source: "siri",
      });
      attendeesForGoogle.push({ email: r.email, displayName: r.displayName });
    }
  }

  const google = await pushEventToGoogle({
    userId,
    localEventId: event.id,
    providerCalendarId: calendar.providerCalendarId ?? null,
    existingProviderEventId: event.providerEventId ?? null,
    timezone: calendar.timezone,
    title,
    description: slots.description ?? null,
    location,
    startsAt,
    endsAt,
    allDay: false,
    attendees: attendeesForGoogle.length ? attendeesForGoogle : undefined,
    sendUpdates: attendeesForGoogle.length > 0,
  });

  const navigation = isValidLocation(location) ? getEventNavigation({ location }) : undefined;

  return {
    status: "created",
    spokenReply: buildSpokenReply(title, startsAt, attendeesForGoogle.length, google.pushed),
    eventId: event.id,
    calendarId: calendar.id,
    navigation,
    attendees: resolved,
    google,
  };
}

function buildSpokenReply(
  title: string,
  startsAt: Date,
  attendeeCount: number,
  pushedToGoogle: boolean,
): string {
  const when = startsAt.toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  const inviteBit = attendeeCount
    ? `, invited ${attendeeCount} guest${attendeeCount === 1 ? "" : "s"}`
    : "";
  const syncBit = pushedToGoogle ? " and synced to Google Calendar" : "";
  return `Added ${title} on ${when}${inviteBit}${syncBit}.`;
}

/** Create a family-kind calendar (and push to Google when the connector is wired). */
export async function createFamilyCalendar(
  userId: string,
  opts: { name?: string | null } = {},
): Promise<CalendarAgentResult> {
  const cal = await createCalendarRow(userId, {
    name: opts.name?.trim() || "Family",
    kind: "family",
    color: "#f97316",
    source: "web",
  });
  return {
    status: "created",
    spokenReply: `Created a family calendar called ${cal.name}.`,
    familyCalendarId: cal.id,
    calendarId: cal.id,
  };
}
