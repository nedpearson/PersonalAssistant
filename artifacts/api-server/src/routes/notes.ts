import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listNotes,
  createNote,
  getNote,
  updateNote,
  deleteNote,
  convertNoteToTask,
  createVoiceTranscriptNote,
  refreshNoteEventSuggestion,
} from "../services/noteService";
import { parseNoteForCalendar } from "../services/calendar/noteCalendarParserService";
import { createEventFromSlots, type CreateEventSlots } from "../services/calendar/calendarAgent";
import { getEventOwnedByUser } from "../services/calendar/calendarService";

const router: IRouter = Router();

const listNotesQuerySchema = z.object({
  category: z.string().optional(),
  type: z.enum(["text", "voice_transcript"]).optional(),
  tag: z.string().optional(),
  linkedObjectType: z.string().optional(),
});

const createNoteSchema = z.object({
  title: z.string().max(255).optional(),
  body: z.string().min(1).max(50000),
  type: z.enum(["text", "voice_transcript"]).optional(),
  tags: z.array(z.string().max(64)).max(20).optional(),
  category: z.string().max(64).optional(),
  pinned: z.boolean().optional(),
  linkedObjectType: z.string().max(50).optional(),
  linkedObjectId: z.string().max(255).optional(),
});

const updateNoteSchema = z.object({
  title: z.string().max(255).nullable().optional(),
  body: z.string().min(1).max(50000).optional(),
  tags: z.array(z.string().max(64)).max(20).nullable().optional(),
  category: z.string().max(64).nullable().optional(),
  pinned: z.boolean().optional(),
  linkedObjectType: z.string().max(50).nullable().optional(),
  linkedObjectId: z.string().max(255).nullable().optional(),
});

const voiceTranscriptSchema = z.object({
  title: z.string().max(255).optional(),
  body: z.string().min(1).max(50000),
  tags: z.array(z.string().max(64)).max(20).optional(),
});

// GET /notes
router.get("/notes", requireAuth, async (req, res) => {
  const parsed = listNotesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const notes = await listNotes((req as AuthRequest).userId, parsed.data);
    res.json({ notes });
  } catch (err) {
    req.log.error({ err }, "list notes failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list notes" });
  }
});

// POST /notes
router.post("/notes", requireAuth, async (req, res) => {
  const parsed = createNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const userId = (req as AuthRequest).userId;
    const note = await createNote(userId, parsed.data);
    const refreshed = await refreshNoteEventSuggestion(userId, note.id, note.body, note.title);
    res.status(201).json({ note: refreshed ?? note });
  } catch (err) {
    req.log.error({ err }, "create note failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create note" });
  }
});

// POST /notes/voice-transcript (must be before /:id)
router.post("/notes/voice-transcript", requireAuth, async (req, res) => {
  const parsed = voiceTranscriptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const userId = (req as AuthRequest).userId;
    const note = await createVoiceTranscriptNote(userId, parsed.data);
    const refreshed = await refreshNoteEventSuggestion(userId, note.id, note.body, note.title);
    res.status(201).json({ note: refreshed ?? note });
  } catch (err) {
    req.log.error({ err }, "create voice transcript note failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create voice transcript note" });
  }
});

// GET /notes/:id
router.get("/notes/:id", requireAuth, async (req, res) => {
  try {
    const note = await getNote((req as AuthRequest).userId, String(req.params.id));
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.json({ note });
  } catch (err) {
    req.log.error({ err }, "get note failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get note" });
  }
});

// PATCH /notes/:id
router.patch("/notes/:id", requireAuth, async (req, res) => {
  const parsed = updateNoteSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const userId = (req as AuthRequest).userId;
    const note = await updateNote(userId, String(req.params.id), parsed.data);
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    let result = note;
    if (parsed.data.body !== undefined || parsed.data.title !== undefined) {
      const refreshed = await refreshNoteEventSuggestion(userId, note.id, note.body, note.title);
      if (refreshed) result = refreshed;
    }
    res.json({ note: result });
  } catch (err) {
    req.log.error({ err }, "update note failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update note" });
  }
});

// DELETE /notes/:id
router.delete("/notes/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteNote((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "delete note failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete note" });
  }
});

// POST /notes/:id/convert-to-task
router.post("/notes/:id/convert-to-task", requireAuth, async (req, res) => {
  try {
    const result = await convertNoteToTask((req as AuthRequest).userId, String(req.params.id));
    if (!result) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.status(201).json({ task: result.task, note: result.note });
  } catch (err) {
    req.log.error({ err }, "convert note to task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to convert note to task" });
  }
});

// POST /notes/:id/convert-to-event
const convertToEventSchema = z.object({
  title: z.string().max(500).nullable().optional(),
  startsAt: z.string().nullable().optional(),
  endsAt: z.string().nullable().optional(),
  location: z.string().max(500).nullable().optional(),
  audience: z.enum(["personal", "family"]).nullable().optional(),
  durationMinutes: z.number().int().positive().max(60 * 24).nullable().optional(),
});
router.post("/notes/:id/convert-to-event", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const noteId = String(req.params.id);
  const parsed = convertToEventSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const note = await getNote(userId, noteId);
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }

    // If the client supplied a confirmed startsAt, skip parsing.
    let slots: CreateEventSlots;
    let confidence: number | null = null;
    if (parsed.data.startsAt) {
      slots = {
        title: parsed.data.title ?? note.title ?? (note.body.slice(0, 80) || "Note"),
        startsAt: parsed.data.startsAt,
        endsAt: parsed.data.endsAt ?? null,
        location: parsed.data.location ?? null,
        description: note.body,
        audience: parsed.data.audience ?? null,
        durationMinutes: parsed.data.durationMinutes ?? null,
      };
    } else {
      const extracted = await parseNoteForCalendar(userId, note.body, note.title);
      confidence = extracted.confidence;
      if (!extracted.startsAt) {
        // Ambiguous — ask the client to prompt the user for a time.
        res.status(200).json({
          status: "needs_datetime",
          spokenReply: "I couldn't find a time in that note — pick one and I'll add it.",
          event: null,
          suggestedTitle: extracted.title ?? note.title ?? (note.body.slice(0, 80) || null),
          suggestedStartsAt: null,
          suggestedEndsAt: null,
          suggestedLocation: extracted.location,
          suggestedAudience: extracted.audience,
          suggestedDurationMinutes: extracted.durationMinutes,
          confidence,
        });
        return;
      }
      slots = {
        title: extracted.title ?? note.title ?? (note.body.slice(0, 80) || "Note"),
        startsAt: extracted.startsAt,
        endsAt: extracted.endsAt,
        location: extracted.location,
        description: note.body,
        audience: extracted.audience,
        durationMinutes: extracted.durationMinutes,
      };
    }

    const result = await createEventFromSlots(userId, slots);
    if (result.status === "created" && result.eventId) {
      const detail = await getEventOwnedByUser(userId, result.eventId);
      res.status(201).json({
        status: "created",
        spokenReply: result.spokenReply,
        event: detail,
        suggestedTitle: null,
        suggestedStartsAt: null,
        suggestedEndsAt: null,
        suggestedLocation: null,
        suggestedAudience: null,
        suggestedDurationMinutes: null,
        confidence,
      });
      return;
    }

    if (result.status === "no_calendar") {
      res.status(200).json({
        status: "no_calendar",
        spokenReply: result.spokenReply,
        event: null,
        suggestedTitle: typeof slots.title === "string" ? slots.title : null,
        suggestedStartsAt: typeof slots.startsAt === "string" ? slots.startsAt : null,
        suggestedEndsAt: typeof slots.endsAt === "string" ? slots.endsAt : null,
        suggestedLocation: slots.location ?? null,
        suggestedAudience: slots.audience ?? null,
        suggestedDurationMinutes: slots.durationMinutes ?? null,
        confidence,
      });
      return;
    }

    // Any other agent status (e.g. needs_datetime fall-through) → ask user.
    res.status(200).json({
      status: "needs_datetime",
      spokenReply: result.spokenReply,
      event: null,
      suggestedTitle: typeof slots.title === "string" ? slots.title : null,
      suggestedStartsAt: typeof slots.startsAt === "string" ? slots.startsAt : null,
      suggestedEndsAt: typeof slots.endsAt === "string" ? slots.endsAt : null,
      suggestedLocation: slots.location ?? null,
      suggestedAudience: slots.audience ?? null,
      suggestedDurationMinutes: slots.durationMinutes ?? null,
      confidence,
    });
  } catch (err) {
    req.log.error({ err }, "convert note to event failed");
    res.status(500).json({ error: "InternalError", message: "Failed to convert note to event" });
  }
});

// POST /notes/:id/convert-to-grocery
router.post("/notes/:id/convert-to-grocery", requireAuth, async (req, res) => {
  try {
    const userId = (req as AuthRequest).userId;
    const note = await getNote(userId, String(req.params.id));
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }

    // Parse note body into individual grocery item names.
    // Supports: newlines, commas, semicolons, bullet points, numbered lists.
    const rawLines = note.body
      .split(/[\n\r]+/)
      .flatMap((line) => line.split(/[;]/))
      .map((s) => s.replace(/^[\s\-•●◦▪▸▹*→>]+/, "").replace(/^\d+[.)]\s*/, "").trim())
      .filter((s) => s.length > 0 && s.length <= 200);

    // If a single line contains comma-separated items (and it's > 2 items), split further
    const itemNames: string[] = [];
    for (const line of rawLines) {
      const parts = line.split(",").map((p) => p.trim()).filter((p) => p.length > 0);
      if (parts.length >= 2) {
        itemNames.push(...parts);
      } else {
        itemNames.push(line);
      }
    }

    if (itemNames.length === 0) {
      res.status(422).json({
        error: "NoItems",
        message: "Could not find any grocery items in this note.",
      });
      return;
    }

    // Import grocery service functions
    const { getOrCreateDefaultList, createGroceryItem } = await import("../services/groceryService");

    const list = await getOrCreateDefaultList(userId);
    const created = [];
    for (const name of itemNames.slice(0, 50)) {
      // Parse optional quantity: "2 gallons milk" → qty=2, unit="gallons", name="milk"
      const qtyMatch = name.match(/^(\d+(?:\.\d+)?)\s*(oz|lb|lbs|gal|gallons?|cups?|pints?|quarts?|kg|g|ct|count|pk|packs?|bags?|boxes?|cans?|bottles?)?\s+(.+)$/i);
      let parsedName = name;
      let qty = 1;
      let unit: string | undefined;
      if (qtyMatch) {
        qty = parseFloat(qtyMatch[1]);
        unit = qtyMatch[2] || undefined;
        parsedName = qtyMatch[3];
      }

      const item = await createGroceryItem(userId, {
        listId: list.id,
        name: parsedName,
        quantity: qty,
        unit,
      });
      created.push(item);
    }

    res.status(201).json({
      ok: true,
      message: `Added ${created.length} item${created.length !== 1 ? "s" : ""} to your grocery list`,
      items: created,
      note,
    });
  } catch (err) {
    req.log.error({ err }, "convert note to grocery failed");
    res.status(500).json({ error: "InternalError", message: "Failed to convert note to grocery items" });
  }
});


export default router;
