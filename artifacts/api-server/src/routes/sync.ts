import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listActivity,
  getSyncStatus,
} from "../services/sync/syncEventService";

const router: IRouter = Router();

const activityQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
  since: z.coerce.date().optional(),
  source: z.string().max(32).optional(),
  objectType: z.string().max(64).optional(),
});

router.get("/sync/activity", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = activityQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  const rows = await listActivity(userId, {
    limit: parsed.data.limit,
    since: parsed.data.since,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    source: parsed.data.source as any,
    objectType: parsed.data.objectType,
  });
  res.json({
    items: rows.map((e) => ({
      id: e.id,
      objectType: e.objectType,
      objectId: e.objectId,
      operation: e.operation,
      source: e.source,
      deviceId: e.deviceId,
      payload: e.payload,
      appliedAt: e.appliedAt.toISOString(),
      toSyncVersion: e.toSyncVersion,
    })),
  });
});

router.get("/sync/status", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const status = await getSyncStatus(userId);
  res.json(status);
});

router.get("/sync/changes", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = activityQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  const rows = await listActivity(userId, {
    limit: parsed.data.limit ?? 100,
    since: parsed.data.since,
  });
  res.json({
    items: rows.map((e) => ({
      id: e.id,
      objectType: e.objectType,
      objectId: e.objectId,
      operation: e.operation,
      source: e.source,
      payload: e.payload,
      appliedAt: e.appliedAt.toISOString(),
      toSyncVersion: e.toSyncVersion,
    })),
    nextSince: rows.length > 0 ? rows[0]!.appliedAt.toISOString() : null,
  });
});

export default router;
