import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  getSnapshot,
  listRecentSituations,
  runOrchestration,
} from "../services/orchestrator/executiveOrchestratorService";

const router: IRouter = Router();

const triggerSchema = z.enum([
  "running_late",
  "morning_kickoff",
  "post_event_arrival",
  "whats_my_situation",
  "optimize_my_day",
]);

const situationBodySchema = z.object({
  trigger: triggerSchema,
  text: z.string().max(2000).optional(),
  eventQuery: z.string().max(200).optional(),
});

router.post("/orchestrator/situation", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = situationBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  try {
    const result = await runOrchestration(userId, {
      trigger: parsed.data.trigger,
      text: parsed.data.text ?? null,
      eventQuery: parsed.data.eventQuery ?? null,
    });
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "orchestrator.situation failed");
    res.status(500).json({
      error: "OrchestratorError",
      message: err instanceof Error ? err.message : "unknown",
    });
  }
});

router.get("/orchestrator/snapshot", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const snapshot = await getSnapshot(userId);
  res.json(snapshot);
});

router.get("/orchestrator/situations/recent", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const limit = z.coerce.number().int().min(1).max(100).safeParse(req.query.limit);
  const rows = await listRecentSituations(userId, limit.success ? limit.data : 20);
  res.json({
    items: rows.map((r) => ({
      id: r.id,
      trigger: r.trigger,
      text: r.text,
      contextSummary: r.contextSummary,
      spokenReply: r.spokenReply,
      deepLink: r.deepLink,
      suggestedActions: r.suggestedActions,
      payload: r.payload,
      createdAt: r.createdAt.toISOString(),
    })),
  });
});

export default router;
