import { Router, type IRouter, type Response } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  listLearned,
  getLearnedById,
  upsertLearned,
  updateLearned,
  deleteLearned,
} from "../services/personalization/learnedPreferenceService";
import { buildPersonalizationSummary } from "../services/personalization/personalizationSummaryService";

const router: IRouter = Router();

const uuidParamSchema = z.object({ id: z.string().uuid() });
function parseIdParam(req: { params: { id?: string } }, res: Response): string | null {
  const parsed = uuidParamSchema.safeParse({ id: req.params.id });
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return parsed.data.id;
}

const createLearnedSchema = z.object({
  category: z.string().min(1).max(64),
  key: z.string().min(1).max(64),
  value: z.unknown(),
  label: z.string().max(128).optional().nullable(),
  confidence: z.number().min(0).max(1).optional().nullable(),
  evidence: z.array(z.string()).max(10).optional().nullable(),
});

const updateLearnedSchema = z.object({
  value: z.unknown().optional(),
  label: z.string().max(128).optional().nullable(),
  confidence: z.number().min(0).max(1).optional().nullable(),
});

router.get("/preferences/summary", requireAuth, async (req: AuthRequest, res) => {
  const summary = await buildPersonalizationSummary(req.userId!);
  res.json(summary);
});

router.get("/preferences/learned", requireAuth, async (req: AuthRequest, res) => {
  const category = typeof req.query.category === "string" ? req.query.category : undefined;
  const items = await listLearned(req.userId!, { category });
  res.json({ items });
});

router.post("/preferences/learned", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createLearnedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", issues: parsed.error.issues });
    return;
  }
  const { category, key, value, label, confidence, evidence } = parsed.data;
  const created = await upsertLearned(req.userId!, {
    category,
    key,
    value,
    label: label ?? undefined,
    source: "explicit",
    confidence: confidence ?? 1.0,
    evidence: evidence ?? undefined,
    rowSource: "web",
  });
  res.status(201).json(created);
});

router.put("/preferences/learned/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseIdParam(req, res);
  if (!id) return;
  const parsed = updateLearnedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", issues: parsed.error.issues });
    return;
  }
  const existing = await getLearnedById(req.userId!, id);
  if (!existing) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  const updated = await updateLearned(req.userId!, id, {
    value: parsed.data.value,
    label: parsed.data.label ?? undefined,
    confidence: parsed.data.confidence ?? undefined,
  });
  if (!updated) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.json(updated);
});

router.delete("/preferences/learned/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseIdParam(req, res);
  if (!id) return;
  const ok = await deleteLearned(req.userId!, id);
  if (!ok) {
    res.status(404).json({ error: "NotFound" });
    return;
  }
  res.status(204).end();
});

export default router;
