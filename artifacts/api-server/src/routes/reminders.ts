import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listReminders,
  createReminder,
  getReminder,
  updateReminder,
  deleteReminder,
  dismissReminder,
} from "../services/reminderService";

const router: IRouter = Router();

const listRemindersQuerySchema = z.object({
  taskId: z.string().uuid().optional(),
  linkedObjectType: z.string().optional(),
  linkedObjectId: z.string().optional(),
  status: z.string().optional(),
});

const createReminderSchema = z.object({
  taskId: z.string().uuid().optional(),
  linkedObjectType: z.string().optional(),
  linkedObjectId: z.string().optional(),
  title: z.string().min(1).max(255),
  message: z.string().optional(),
  remindAt: z.coerce.date(),
  repeatRule: z.string().optional(),
});

const updateReminderSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  message: z.string().nullable().optional(),
  remindAt: z.coerce.date().optional(),
  repeatRule: z.string().nullable().optional(),
  taskId: z.string().uuid().nullable().optional(),
  linkedObjectType: z.string().nullable().optional(),
  linkedObjectId: z.string().nullable().optional(),
});

// GET /reminders
router.get("/reminders", requireAuth, async (req, res) => {
  const parsed = listRemindersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const reminders = await listReminders((req as AuthRequest).userId, parsed.data);
    res.json({ reminders });
  } catch (err) {
    req.log.error(err, "listReminders failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list reminders" });
  }
});

// POST /reminders
router.post("/reminders", requireAuth, async (req, res) => {
  const parsed = createReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const reminder = await createReminder((req as AuthRequest).userId, parsed.data);
    res.status(201).json({ reminder });
  } catch (err) {
    req.log.error(err, "createReminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create reminder" });
  }
});

// GET /reminders/:id
router.get("/reminders/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  try {
    const reminder = await getReminder((req as AuthRequest).userId, id);
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error(err, "getReminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get reminder" });
  }
});

// PATCH /reminders/:id
router.patch("/reminders/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const parsed = updateReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const reminder = await updateReminder((req as AuthRequest).userId, id, parsed.data);
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error(err, "updateReminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update reminder" });
  }
});

// DELETE /reminders/:id
router.delete("/reminders/:id", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  try {
    const reminder = await deleteReminder((req as AuthRequest).userId, id);
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.status(204).end();
  } catch (err) {
    req.log.error(err, "deleteReminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete reminder" });
  }
});

// POST /reminders/:id/dismiss
router.post("/reminders/:id/dismiss", requireAuth, async (req, res) => {
  const id = String(req.params.id);
  try {
    const reminder = await dismissReminder((req as AuthRequest).userId, id);
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error(err, "dismissReminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to dismiss reminder" });
  }
});

export default router;
