import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  dismissPrediction,
  listActivePredictions,
  runPredictions,
} from "../services/predictive/predictiveAssistantService";

const router: IRouter = Router();

const PREDICTION_KINDS = [
  "forgotten_grocery",
  "pantry_depletion",
  "lateness",
  "schedule_conflict",
  "missing_meal_plan",
] as const;
type PredictionKind = (typeof PREDICTION_KINDS)[number];

const listQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
  kinds: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .transform((v): PredictionKind[] | undefined => {
      if (v === undefined) return undefined;
      const list = Array.isArray(v) ? v : v.split(",");
      const out: PredictionKind[] = [];
      for (const k of list) {
        if ((PREDICTION_KINDS as readonly string[]).includes(k.trim())) {
          out.push(k.trim() as PredictionKind);
        }
      }
      return out.length > 0 ? out : undefined;
    }),
});

router.get("/predictions/active", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = listQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "InvalidQuery", message: parsed.error.message });
    return;
  }
  const rows = await listActivePredictions(userId, {
    limit: parsed.data.limit,
    kinds: parsed.data.kinds,
  });
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      severity: r.severity,
      title: r.title,
      body: r.body,
      payload: r.payload,
      suggestedActions: r.suggestedActions,
      linkedObjectType: r.linkedObjectType,
      linkedObjectId: r.linkedObjectId,
      score: r.score,
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

const idParamSchema = z.object({ id: z.string().uuid() });

router.post("/predictions/:id/dismiss", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsedId = idParamSchema.safeParse({ id: req.params.id });
  if (!parsedId.success) {
    res
      .status(422)
      .json({ error: "InvalidParam", message: "id must be a uuid" });
    return;
  }
  const row = await dismissPrediction(userId, parsedId.data.id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Prediction not found" });
    return;
  }
  res.json({
    ok: true,
    prediction: {
      id: row.id,
      dismissedAt: row.dismissedAt ? row.dismissedAt.toISOString() : null,
    },
  });
});

router.post("/predictions/run", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const result = await runPredictions(userId);
  res.json({
    count: result.predictions.length,
    errors: result.errors,
  });
});

export default router;
