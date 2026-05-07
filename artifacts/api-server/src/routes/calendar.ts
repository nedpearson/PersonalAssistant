import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { requireConnectorOwner } from "../middleware/requireConnectorOwner";
import { syncCalendars, getCalendarsForUser, getEventsForUser } from "../services/calendarSync";
import { deleteEvent } from "../services/googleCalendar";
import {
  createEventFromSlots,
  createFamilyCalendar,
} from "../services/calendar/calendarAgent";
import {
  getEventOwnedByUser,
  addAttendeeToEvent,
  createCalendar,
  getCalendarOwnedByUser,
  updateEvent,
} from "../services/calendar/calendarService";
import { pushEventToGoogle } from "../services/calendar/calendarSyncService";
import { updateEvent as googleUpdateEvent } from "../services/googleCalendar";
import { getEventNavigation } from "../services/calendar/eventNavigationService";
import { db, calendarsTable, calendarEventsTable, voiceCapturesTable } from "@workspace/db";
import { eq, and, desc, isNull } from "drizzle-orm";

const router: IRouter = Router();

// POST /calendar/sync — pull from Google Calendar into DB
router.post("/calendar/sync", requireAuth, requireConnectorOwner, async (req, res) => {
  try {
    const result = await syncCalendars((req as AuthRequest).userId);
    res.json({ ok: true, ...result });
  } catch (err) {
    req.log.error({ err }, "calendar sync failed");
    const e = err as Error;
    res.status(502).json({ error: "SyncError", message: e.message });
  }
});

// GET /calendar/calendars — list user's synced calendars
router.get("/calendar/calendars", requireAuth, async (req, res) => {
  try {
    const calendars = await getCalendarsForUser((req as AuthRequest).userId);
    res.json({ calendars });
  } catch (err) {
    req.log.error({ err }, "list calendars failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list calendars" });
  }
});

// POST /calendar/calendars — create a local (or family) calendar
const createCalendarSchema = z.object({
  name: z.string().min(1).max(120),
  kind: z.enum(["personal", "family", "shared"]).optional(),
  color: z.string().max(16).optional(),
  timezone: z.string().max(64).optional(),
});
router.post("/calendar/calendars", requireAuth, async (req, res) => {
  const parsed = createCalendarSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const userId = (req as AuthRequest).userId;
  if (parsed.data.kind === "family" && !parsed.data.name) {
    const result = await createFamilyCalendar(userId);
    res.status(201).json({ calendar: { id: result.familyCalendarId } });
    return;
  }
  const cal = await createCalendar(userId, {
    name: parsed.data.name,
    kind: parsed.data.kind ?? "personal",
    color: parsed.data.color ?? null,
    timezone: parsed.data.timezone ?? "UTC",
    source: "web",
  });
  res.status(201).json({ calendar: cal });
});

// GET /calendar/events — list events in a date range
const eventsQuerySchema = z.object({
  from: z.string().optional(),
  to: z.string().optional(),
});

router.get("/calendar/events", requireAuth, async (req, res) => {
  const parsed = eventsQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const from = parsed.data.from ? new Date(parsed.data.from) : undefined;
    const to = parsed.data.to ? new Date(parsed.data.to) : undefined;
    const events = await getEventsForUser((req as AuthRequest).userId, from, to);
    res.json({ events });
  } catch (err) {
    req.log.error({ err }, "list events failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list events" });
  }
});

// POST /calendar/events — create an event (local + Google + attendees)
const createEventSchema = z.object({
  calendarId: z.string().uuid().optional(),
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional(),
  location: z.string().max(500).optional(),
  startsAt: z.string(),
  endsAt: z.string().optional(),
  allDay: z.boolean().optional().default(false),
  attendees: z.array(z.string().min(1).max(320)).max(50).optional(),
  familyMember: z.string().max(120).optional(),
  familyMemberIds: z.array(z.string().uuid()).max(20).optional(),
  audience: z.enum(["personal", "family"]).optional(),
  durationMinutes: z.number().int().positive().max(60 * 24).optional(),
});

router.post("/calendar/events", requireAuth, requireConnectorOwner, async (req, res) => {
  const parsed = createEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const userId = (req as AuthRequest).userId;
  try {
    const result = await createEventFromSlots(userId, parsed.data);
    if (result.status === "created" && result.eventId) {
      const detail = await getEventOwnedByUser(userId, result.eventId);
      res.status(201).json({
        event: detail,
        navigation: result.navigation ?? null,
        google: result.google,
      });
      return;
    }
    res.status(202).json({
      status: result.status,
      spokenReply: result.spokenReply,
      needsEmailFor: result.needsEmailFor ?? null,
    });
  } catch (err) {
    req.log.error({ err }, "create event failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create event" });
  }
});

// GET /calendar/events/:id — single event with attendees + navigation links
router.get("/calendar/events/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const eventId = String(req.params.id);
  const detail = await getEventOwnedByUser(userId, eventId);
  if (!detail) {
    res.status(404).json({ error: "NotFound", message: "Event not found" });
    return;
  }
  res.json({
    event: detail,
    navigation: getEventNavigation({ location: detail.location }),
  });
});

// PATCH /calendar/events/:id — edit/reschedule an existing event
const updateEventSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(5000).nullable().optional(),
  location: z.string().max(500).nullable().optional(),
  startsAt: z.string().optional(),
  endsAt: z.string().optional(),
  durationMinutes: z.number().int().positive().max(60 * 24).optional(),
  allDay: z.boolean().optional(),
  calendarId: z.string().uuid().optional(),
  familyMemberIds: z.array(z.string().uuid()).max(20).optional(),
  confirmed: z.boolean().optional(),
});

router.patch("/calendar/events/:id", requireAuth, requireConnectorOwner, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const eventId = String(req.params.id);
  const parsed = updateEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const { confirmed, startsAt, endsAt, ...rest } = parsed.data;
  const startsAtDate = startsAt ? new Date(startsAt) : undefined;
  const endsAtDate = endsAt ? new Date(endsAt) : undefined;
  if (startsAt && (!startsAtDate || Number.isNaN(startsAtDate.getTime()))) {
    res.status(422).json({ error: "ValidationError", message: "startsAt must be a valid ISO date" });
    return;
  }
  if (endsAt && (!endsAtDate || Number.isNaN(endsAtDate.getTime()))) {
    res.status(422).json({ error: "ValidationError", message: "endsAt must be a valid ISO date" });
    return;
  }
  try {
    const result = await updateEvent(
      userId,
      eventId,
      { ...rest, startsAt: startsAtDate, endsAt: endsAtDate, source: "web" },
      { confirmed: confirmed === true },
    );
    if (result.status === "not_found") {
      res.status(404).json({ error: "NotFound", message: "Event not found" });
      return;
    }
    if (result.status === "invalid_family_member") {
      res.status(422).json({
        error: "InvalidFamilyMember",
        message: "One or more familyMemberIds do not belong to this user.",
        invalidFamilyMemberIds: result.invalidFamilyMemberIds ?? [],
      });
      return;
    }
    if (result.status === "needs_confirmation") {
      const pc = result.pendingChange!;
      res.status(200).json({
        status: "needs_confirmation",
        event: null,
        navigation: null,
        google: null,
        spokenReply:
          `This event has attendees — confirm rescheduling from ${pc.oldStartsAt.toISOString()} to ${pc.newStartsAt.toISOString()}.`,
      });
      return;
    }

    // Push to Google when the event is mirrored there.
    const updatedRow = result.event!;
    const cal = await getCalendarOwnedByUser(userId, updatedRow.calendarId);
    let google: { pushed: boolean; providerEventId: string | null; error: string | null } = {
      pushed: false,
      providerEventId: updatedRow.providerEventId,
      error: null,
    };
    if (cal?.providerCalendarId) {
      if (updatedRow.providerEventId) {
        try {
          await googleUpdateEvent(cal.providerCalendarId, updatedRow.providerEventId, {
            summary: updatedRow.title,
            description: updatedRow.description ?? undefined,
            location: updatedRow.location ?? undefined,
            start: updatedRow.allDay
              ? { date: updatedRow.startsAt.toISOString().slice(0, 10) }
              : { dateTime: updatedRow.startsAt.toISOString(), timeZone: cal.timezone ?? "UTC" },
            end: updatedRow.allDay
              ? { date: updatedRow.endsAt.toISOString().slice(0, 10) }
              : { dateTime: updatedRow.endsAt.toISOString(), timeZone: cal.timezone ?? "UTC" },
          });
          google = { pushed: true, providerEventId: updatedRow.providerEventId, error: null };
        } catch (err) {
          req.log.warn({ err }, "google calendar update failed");
          google = {
            pushed: false,
            providerEventId: updatedRow.providerEventId,
            error: err instanceof Error ? err.message : String(err),
          };
        }
      } else {
        // Not yet pushed — create on Google now.
        google = await pushEventToGoogle({
          userId,
          localEventId: updatedRow.id,
          providerCalendarId: cal.providerCalendarId,
          existingProviderEventId: null,
          timezone: cal.timezone,
          title: updatedRow.title,
          description: updatedRow.description,
          location: updatedRow.location,
          startsAt: updatedRow.startsAt,
          endsAt: updatedRow.endsAt,
          allDay: updatedRow.allDay,
        });
      }
    }

    const detail = await getEventOwnedByUser(userId, eventId);
    res.status(200).json({
      status: "updated",
      event: detail,
      navigation: detail?.location ? getEventNavigation({ location: detail.location }) : null,
      google,
    });
  } catch (err) {
    req.log.error({ err }, "update event failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update event" });
  }
});

// POST /calendar/events/:id/attendees — add an attendee to an existing event
const addAttendeeSchema = z.object({
  email: z.string().email().max(320),
  displayName: z.string().max(255).optional(),
});
router.post("/calendar/events/:id/attendees", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = addAttendeeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const detail = await getEventOwnedByUser(userId, String(req.params.id));
  if (!detail) {
    res.status(404).json({ error: "NotFound", message: "Event not found" });
    return;
  }
  const att = await addAttendeeToEvent(userId, detail.id, {
    email: parsed.data.email,
    displayName: parsed.data.displayName ?? null,
    source: "web",
  });
  res.status(201).json({ attendee: att });
});

// GET /calendar/inbox — voice captures whose calendar intent didn't have
// enough info to schedule (date/time missing, attendee email missing).
router.get("/calendar/inbox", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await db
    .select()
    .from(voiceCapturesTable)
    .where(
      and(
        eq(voiceCapturesTable.userId, userId),
        eq(voiceCapturesTable.status, "needs_confirmation"),
        isNull(voiceCapturesTable.deletedAt),
      ),
    )
    .orderBy(desc(voiceCapturesTable.capturedAt))
    .limit(50);
  const items = rows
    .filter((r) =>
      r.intent === "create_calendar_event" ||
      r.intent === "create_family_event",
    )
    .map((r) => ({
      id: r.id,
      transcript: r.transcript,
      intent: r.intent,
      capturedAt: r.capturedAt.toISOString(),
    }));
  res.json({ items });
});

// DELETE /calendar/events/:id
router.delete("/calendar/events/:id", requireAuth, requireConnectorOwner, async (req, res) => {
  const userId = (req as AuthRequest).userId;

  const eventId = String(req.params.id);
  const [ev] = await db
    .select()
    .from(calendarEventsTable)
    .where(and(eq(calendarEventsTable.id, eventId), eq(calendarEventsTable.userId, userId)));

  if (!ev) {
    res.status(404).json({ error: "NotFound", message: "Event not found" });
    return;
  }

  const cal = await getCalendarOwnedByUser(userId, ev.calendarId);
  if (cal?.providerCalendarId && ev.providerEventId) {
    try {
      await deleteEvent(cal.providerCalendarId, ev.providerEventId);
    } catch (err) {
      req.log.warn({ err }, "Google Calendar delete failed, removing locally anyway");
    }
  }

  await db.delete(calendarEventsTable).where(eq(calendarEventsTable.id, ev.id));
  res.status(204).send();
});

export default router;
