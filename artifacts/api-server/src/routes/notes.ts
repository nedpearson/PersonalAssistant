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
} from "../services/noteService";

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
    const note = await createNote((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ note });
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
    const note = await createVoiceTranscriptNote((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ note });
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
    const note = await updateNote((req as AuthRequest).userId, String(req.params.id), parsed.data);
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.json({ note });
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

// POST /notes/:id/convert-to-event-placeholder
router.post("/notes/:id/convert-to-event-placeholder", requireAuth, async (req, res) => {
  try {
    const note = await getNote((req as AuthRequest).userId, String(req.params.id));
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.json({ ok: true, placeholder: true, message: "Calendar event creation coming in a future update", note });
  } catch (err) {
    req.log.error({ err }, "convert note to event placeholder failed");
    res.status(500).json({ error: "InternalError", message: "Failed" });
  }
});

// POST /notes/:id/convert-to-grocery
router.post("/notes/:id/convert-to-grocery", requireAuth, async (req, res) => {
  try {
    const note = await getNote((req as AuthRequest).userId, String(req.params.id));
    if (!note) {
      res.status(404).json({ error: "NotFound", message: "Note not found" });
      return;
    }
    res.json({ ok: true, placeholder: true, message: "Grocery item creation coming in a future update", note });
  } catch (err) {
    req.log.error({ err }, "convert note to grocery failed");
    res.status(500).json({ error: "InternalError", message: "Failed" });
  }
});

export default router;
