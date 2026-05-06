import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  createAlarm,
  listAlarms,
  getAlarm,
  setAlarmEnabled,
  setAlarmNativeBinding,
  deleteAlarm,
} from "../services/alarmService";
import {
  createTimer,
  listTimers,
  getTimer,
  cancelTimer,
  setTimerNativeBinding,
} from "../services/timerService";
import {
  recordScheduledDelivery,
  upsertAppleReminderMapping,
  listDeliveriesForReminder,
} from "../services/reminderDeliveryService";

const router: IRouter = Router();

const createAlarmSchema = z.object({
  label: z.string().min(1).max(255),
  triggerAt: z.coerce.date(),
  repeat: z
    .object({
      weekdays: z.array(z.number().int().min(1).max(7)).optional(),
      timeOfDay: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      timezone: z.string().optional(),
    })
    .nullable()
    .optional(),
  sound: z.string().max(64).nullable().optional(),
  snoozeMinutes: z.number().int().min(0).max(60).optional(),
});

router.get("/alarms", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await listAlarms(userId);
  res.json({ alarms: rows });
});

router.post("/alarms", requireAuth, async (req, res) => {
  const parsed = createAlarmSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const userId = (req as AuthRequest).userId;
  const alarm = await createAlarm(userId, {
    ...parsed.data,
    repeat: parsed.data.repeat ?? null,
  });
  res.status(201).json({ alarm });
});

router.get("/alarms/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const row = await getAlarm(userId, String(req.params.id));
  if (!row) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json({ alarm: row });
});

router.patch("/alarms/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const body = z
    .object({
      enabled: z.boolean().optional(),
      nativeId: z.string().max(128).nullable().optional(),
      nativeKind: z.enum(["alarmkit", "notification"]).nullable().optional(),
    })
    .safeParse(req.body);
  if (!body.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(body.error) });
    return;
  }
  let row = null;
  if (typeof body.data.enabled === "boolean") {
    row = await setAlarmEnabled(userId, String(req.params.id), body.data.enabled);
  }
  if (body.data.nativeId !== undefined || body.data.nativeKind !== undefined) {
    row = await setAlarmNativeBinding(userId, String(req.params.id), {
      nativeId: body.data.nativeId ?? null,
      nativeKind: body.data.nativeKind ?? null,
    });
  }
  if (!row) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json({ alarm: row });
});

router.delete("/alarms/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  await deleteAlarm(userId, String(req.params.id));
  res.json({ ok: true });
});

// ─── Timers ────────────────────────────────────────────────────────────────

const createTimerSchema = z.object({
  label: z.string().max(255).nullable().optional(),
  durationSeconds: z.number().int().min(1).max(24 * 60 * 60),
});

router.get("/timers", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  res.json({ timers: await listTimers(userId) });
});

router.post("/timers", requireAuth, async (req, res) => {
  const parsed = createTimerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const userId = (req as AuthRequest).userId;
  const timer = await createTimer(userId, parsed.data);
  res.status(201).json({ timer });
});

router.get("/timers/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const t = await getTimer(userId, String(req.params.id));
  if (!t) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json({ timer: t });
});

router.patch("/timers/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const body = z
    .object({
      nativeId: z.string().max(128).nullable().optional(),
      nativeKind: z.enum(["alarmkit", "notification"]).nullable().optional(),
    })
    .safeParse(req.body);
  if (!body.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(body.error) });
    return;
  }
  const row = await setTimerNativeBinding(userId, String(req.params.id), {
    nativeId: body.data.nativeId ?? null,
    nativeKind: body.data.nativeKind ?? null,
  });
  if (!row) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json({ timer: row });
});

router.delete("/timers/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  await cancelTimer(userId, String(req.params.id));
  res.json({ ok: true });
});

// ─── Reminder deliveries (native scheduling callbacks) ────────────────────

const recordDeliverySchema = z.object({
  reminderId: z.string().uuid(),
  channel: z.enum(["local_notification", "push", "apple_reminder", "email", "sms"]),
  scheduledFor: z.coerce.date(),
  providerId: z.string().max(255).nullable().optional(),
  payload: z.record(z.string(), z.unknown()).nullable().optional(),
});

router.post("/reminders/:id/deliveries", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = recordDeliverySchema.safeParse({ ...req.body, reminderId: String(req.params.id) });
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const delivery = await recordScheduledDelivery(userId, parsed.data);
    res.status(201).json({ delivery });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: "NotFound", message: e.message });
  }
});

router.get("/reminders/:id/deliveries", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  try {
    const rows = await listDeliveriesForReminder(userId, String(req.params.id));
    res.json({ deliveries: rows });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: "NotFound", message: e.message });
  }
});

const appleMappingSchema = z.object({
  reminderId: z.string().uuid(),
  appleItemId: z.string().min(1).max(255),
  listName: z.string().max(128).nullable().optional(),
});

router.post("/reminders/:id/apple-mapping", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = appleMappingSchema.safeParse({ ...req.body, reminderId: String(req.params.id) });
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const mapping = await upsertAppleReminderMapping(userId, parsed.data);
    res.status(201).json({ mapping });
  } catch (err) {
    const e = err as Error & { status?: number };
    res.status(e.status ?? 500).json({ error: "NotFound", message: e.message });
  }
});

export default router;
