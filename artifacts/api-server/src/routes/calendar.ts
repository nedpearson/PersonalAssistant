import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { syncCalendars, getCalendarsForUser, getEventsForUser } from "../services/calendarSync";
import { createEvent, updateEvent, deleteEvent } from "../services/googleCalendar";
import { db, calendarsTable, calendarEventsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";

const router: IRouter = Router();

// POST /calendar/sync — pull from Google Calendar into DB
router.post("/calendar/sync", requireAuth, async (req, res) => {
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

// POST /calendar/events — create an event in Google Calendar + DB
const createEventSchema = z.object({
  calendarId: z.string(),
  title: z.string().min(1),
  description: z.string().optional(),
  location: z.string().optional(),
  startsAt: z.string(),
  endsAt: z.string(),
  allDay: z.boolean().optional().default(false),
});

router.post("/calendar/events", requireAuth, async (req, res) => {
  const parsed = createEventSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const userId = (req as AuthRequest).userId;
  const { calendarId, title, description, location, startsAt, endsAt, allDay } = parsed.data;

  // Verify the calendar belongs to this user
  const [cal] = await db
    .select()
    .from(calendarsTable)
    .where(and(eq(calendarsTable.id, calendarId), eq(calendarsTable.userId, userId)));

  if (!cal || !cal.providerCalendarId) {
    res.status(404).json({ error: "NotFound", message: "Calendar not found" });
    return;
  }

  try {
    const gcalEvent = allDay
      ? {
          summary: title,
          description,
          location,
          start: { date: startsAt.slice(0, 10) },
          end: { date: endsAt.slice(0, 10) },
        }
      : {
          summary: title,
          description,
          location,
          start: { dateTime: startsAt, timeZone: cal.timezone },
          end: { dateTime: endsAt, timeZone: cal.timezone },
        };

    const created = await createEvent(cal.providerCalendarId, gcalEvent);

    const [dbEvent] = await db
      .insert(calendarEventsTable)
      .values({
        userId,
        calendarId,
        title,
        description: description ?? null,
        location: location ?? null,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        allDay,
        providerEventId: created.id,
        source: "google",
      })
      .returning();

    res.status(201).json({ event: dbEvent });
  } catch (err) {
    req.log.error({ err }, "create event failed");
    const e = err as Error;
    res.status(502).json({ error: "SyncError", message: e.message });
  }
});

// DELETE /calendar/events/:id
router.delete("/calendar/events/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;

  const eventId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const [ev] = await db
    .select()
    .from(calendarEventsTable)
    .where(and(eq(calendarEventsTable.id, eventId), eq(calendarEventsTable.userId, userId)));

  if (!ev) {
    res.status(404).json({ error: "NotFound", message: "Event not found" });
    return;
  }

  const [cal] = await db
    .select()
    .from(calendarsTable)
    .where(eq(calendarsTable.id, ev.calendarId));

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
