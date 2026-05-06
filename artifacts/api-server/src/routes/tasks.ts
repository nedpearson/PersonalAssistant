import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listTasks,
  createTask,
  getTask,
  updateTask,
  deleteTask,
  completeTask,
  uncompleteTask,
} from "../services/taskService";
import { listReminders, createReminder, getReminder, updateReminder, deleteReminder, dismissReminder } from "../services/reminderService";

const router: IRouter = Router();

// ─── Tasks ────────────────────────────────────────────────────────────────────

const listTasksQuerySchema = z.object({
  view: z.enum(["today", "upcoming", "overdue", "completed", "all"]).optional(),
  category: z.string().optional(),
  priority: z.coerce.number().int().min(0).max(4).optional(),
});

const createTaskSchema = z.object({
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional(),
  notes: z.string().max(5000).optional(),
  category: z.string().max(64).optional(),
  priority: z.number().int().min(0).max(4).optional(),
  dueAt: z.string().datetime().optional(),
  recurringRule: z.record(z.string(), z.unknown()).optional(),
  linkedObjectType: z.string().max(50).optional(),
  linkedObjectId: z.string().max(255).optional(),
  parentTaskId: z.string().uuid().optional(),
});

const updateTaskSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  description: z.string().max(5000).nullable().optional(),
  notes: z.string().max(5000).nullable().optional(),
  category: z.string().max(64).nullable().optional(),
  priority: z.number().int().min(0).max(4).optional(),
  dueAt: z.string().datetime().nullable().optional(),
  isCompleted: z.boolean().optional(),
  recurringRule: z.record(z.string(), z.unknown()).nullable().optional(),
  linkedObjectType: z.string().max(50).nullable().optional(),
  linkedObjectId: z.string().max(255).nullable().optional(),
  parentTaskId: z.string().uuid().nullable().optional(),
});

// GET /tasks
router.get("/tasks", requireAuth, async (req, res) => {
  const parsed = listTasksQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const tasks = await listTasks((req as AuthRequest).userId, parsed.data);
    res.json({ tasks });
  } catch (err) {
    req.log.error({ err }, "list tasks failed");
    res.status(500).json({ error: "InternalError", message: "Failed to list tasks" });
  }
});

// POST /tasks
router.post("/tasks", requireAuth, async (req, res) => {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const data = parsed.data;
    const task = await createTask((req as AuthRequest).userId, {
      ...data,
      dueAt: data.dueAt ? new Date(data.dueAt) : undefined,
    });
    res.status(201).json({ task });
  } catch (err) {
    req.log.error({ err }, "create task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create task" });
  }
});

// GET /tasks/:id
router.get("/tasks/:id", requireAuth, async (req, res) => {
  try {
    const task = await getTask((req as AuthRequest).userId, String(req.params.id));
    if (!task) {
      res.status(404).json({ error: "NotFound", message: "Task not found" });
      return;
    }
    res.json({ task });
  } catch (err) {
    req.log.error({ err }, "get task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get task" });
  }
});

// PATCH /tasks/:id
router.patch("/tasks/:id", requireAuth, async (req, res) => {
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const data = parsed.data;
    const task = await updateTask((req as AuthRequest).userId, String(req.params.id), {
      ...data,
      dueAt: data.dueAt !== undefined ? (data.dueAt ? new Date(data.dueAt) : null) : undefined,
    });
    if (!task) {
      res.status(404).json({ error: "NotFound", message: "Task not found" });
      return;
    }
    res.json({ task });
  } catch (err) {
    req.log.error({ err }, "update task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update task" });
  }
});

// DELETE /tasks/:id
router.delete("/tasks/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteTask((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Task not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "delete task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete task" });
  }
});

// POST /tasks/:id/complete
router.post("/tasks/:id/complete", requireAuth, async (req, res) => {
  try {
    const task = await completeTask((req as AuthRequest).userId, String(req.params.id));
    if (!task) {
      res.status(404).json({ error: "NotFound", message: "Task not found" });
      return;
    }
    res.json({ task });
  } catch (err) {
    req.log.error({ err }, "complete task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to complete task" });
  }
});

// POST /tasks/:id/uncomplete
router.post("/tasks/:id/uncomplete", requireAuth, async (req, res) => {
  try {
    const task = await uncompleteTask((req as AuthRequest).userId, String(req.params.id));
    if (!task) {
      res.status(404).json({ error: "NotFound", message: "Task not found" });
      return;
    }
    res.json({ task });
  } catch (err) {
    req.log.error({ err }, "uncomplete task failed");
    res.status(500).json({ error: "InternalError", message: "Failed to uncomplete task" });
  }
});

// ─── Reminders (task-scoped and standalone) ───────────────────────────────────

const listRemindersQuerySchema = z.object({
  taskId: z.string().uuid().optional(),
  linkedObjectType: z.string().optional(),
  linkedObjectId: z.string().optional(),
  status: z.string().optional(),
});

const createReminderSchema = z.object({
  taskId: z.string().uuid().optional(),
  linkedObjectType: z.string().max(50).optional(),
  linkedObjectId: z.string().max(255).optional(),
  title: z.string().min(1).max(255),
  message: z.string().max(1000).optional(),
  remindAt: z.string().datetime(),
  repeatRule: z.string().max(100).optional(),
});

const updateReminderSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  message: z.string().max(1000).nullable().optional(),
  remindAt: z.string().datetime().optional(),
  repeatRule: z.string().max(100).nullable().optional(),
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
    req.log.error({ err }, "list reminders failed");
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
    const data = parsed.data;
    const reminder = await createReminder((req as AuthRequest).userId, {
      ...data,
      remindAt: new Date(data.remindAt),
    });
    res.status(201).json({ reminder });
  } catch (err) {
    req.log.error({ err }, "create reminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to create reminder" });
  }
});

// GET /reminders/:id
router.get("/reminders/:id", requireAuth, async (req, res) => {
  try {
    const reminder = await getReminder((req as AuthRequest).userId, String(req.params.id));
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error({ err }, "get reminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to get reminder" });
  }
});

// PATCH /reminders/:id
router.patch("/reminders/:id", requireAuth, async (req, res) => {
  const parsed = updateReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const data = parsed.data;
    const reminder = await updateReminder((req as AuthRequest).userId, String(req.params.id), {
      ...data,
      remindAt: data.remindAt ? new Date(data.remindAt) : undefined,
    });
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error({ err }, "update reminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to update reminder" });
  }
});

// DELETE /reminders/:id
router.delete("/reminders/:id", requireAuth, async (req, res) => {
  try {
    const deleted = await deleteReminder((req as AuthRequest).userId, String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "delete reminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to delete reminder" });
  }
});

// POST /reminders/:id/dismiss
router.post("/reminders/:id/dismiss", requireAuth, async (req, res) => {
  try {
    const reminder = await dismissReminder((req as AuthRequest).userId, String(req.params.id));
    if (!reminder) {
      res.status(404).json({ error: "NotFound", message: "Reminder not found" });
      return;
    }
    res.json({ reminder });
  } catch (err) {
    req.log.error({ err }, "dismiss reminder failed");
    res.status(500).json({ error: "InternalError", message: "Failed to dismiss reminder" });
  }
});

export default router;
