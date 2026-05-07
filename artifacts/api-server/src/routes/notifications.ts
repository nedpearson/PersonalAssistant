import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listNotifications,
  unreadCount,
  markRead,
  markAllRead,
  dismiss,
} from "../services/notifications/notificationSchedulerService";

const router: IRouter = Router();

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  unreadOnly: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .optional(),
  category: z.string().max(64).optional(),
});

router.get("/notifications", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  const unreadOnly =
    parsed.data.unreadOnly === true || parsed.data.unreadOnly === "true";
  const rows = await listNotifications(userId, {
    limit: parsed.data.limit,
    unreadOnly,
    // category accepts arbitrary string to forward-compat new categories
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    category: parsed.data.category as any,
  });
  res.json({
    items: rows.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      category: n.category,
      deepLink: n.deepLink,
      linkedObjectType: n.linkedObjectType,
      linkedObjectId: n.linkedObjectId,
      readAt: n.readAt?.toISOString() ?? null,
      sentAt: n.sentAt?.toISOString() ?? null,
      scheduledFor:
        (n.metadata as Record<string, unknown> | null)?.["scheduledFor"] ?? null,
      source: n.source,
      createdAt: n.createdAt.toISOString(),
      updatedAt: n.updatedAt.toISOString(),
    })),
  });
});

router.get("/notifications/unread-count", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const c = await unreadCount(userId);
  res.json({ count: c });
});

router.post("/notifications/:id/read", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = typeof req.params.id === "string" ? req.params.id : undefined;
  if (!id) {
    res.status(400).json({ error: "MissingId" });
    return;
  }
  const row = await markRead(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json({ ok: true });
});

router.post("/notifications/mark-all-read", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const updated = await markAllRead(userId);
  res.json({ ok: true, updated });
});

router.delete("/notifications/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = typeof req.params.id === "string" ? req.params.id : undefined;
  if (!id) {
    res.status(400).json({ error: "MissingId" });
    return;
  }
  const row = await dismiss(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.status(204).end();
});

export default router;
