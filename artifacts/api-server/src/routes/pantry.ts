import { Router, type IRouter, type Response } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  recordScan,
  listScans,
  getScanWithDetections,
} from "../services/pantry/fridgeScanService";
import { findCookableRecipes } from "../services/pantry/cookableRecipesService";

const router: IRouter = Router();

const uuidParam = z.object({ id: z.string().uuid() });
function parseId(req: { params: { id?: string } }, res: Response): string | null {
  const p = uuidParam.safeParse({ id: req.params.id });
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return p.data.id;
}

const detectedItemSchema = z.object({
  name: z.string().min(1),
  category: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  estimatedQuantity: z.number().nonnegative().nullable().optional(),
  unit: z.string().nullable().optional(),
});

const recordScanBody = z.object({
  imageUrl: z.string().min(1),
  visionModel: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  detectedItems: z.array(detectedItemSchema).default([]),
  source: z.enum(["web", "mobile", "siri", "ai", "system"]).optional(),
});

router.post("/pantry/scans", requireAuth, async (req: AuthRequest, res) => {
  const parsed = recordScanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await recordScan(req.userId, parsed.data);
  res.status(201).json(result);
});

router.get("/pantry/scans", requireAuth, async (req: AuthRequest, res) => {
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  const scans = await listScans(req.userId, {
    limit: Number.isFinite(limit) ? limit : undefined,
  });
  res.json({ scans });
});

router.get("/pantry/scans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const result = await getScanWithDetections(req.userId, id);
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Scan not found." });
    return;
  }
  res.json(result);
});

const cookableBody = z.object({
  ingredient: z.string().nullable().optional(),
  limit: z.number().int().positive().max(100).optional(),
});

router.post("/pantry/cookable", requireAuth, async (req: AuthRequest, res) => {
  const parsed = cookableBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await findCookableRecipes(req.userId, {
    ingredient: parsed.data.ingredient ?? null,
    limit: parsed.data.limit,
  });
  res.json(result);
});

export default router;
