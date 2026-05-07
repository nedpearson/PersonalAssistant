import { Router } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { buildDailyBriefing, type BriefingScope } from "../services/briefing/dailyBriefingService";
import { runPredictionsSilent } from "../services/predictive/predictiveAssistantService";

const router = Router();

const scopeSchema = z.enum([
  "full",
  "kids",
  "orders",
  "doordash_drafts",
  "reminders_alarms",
  "leave_soon",
]);

router.get("/briefing/daily", requireAuth, async (req: AuthRequest, res) => {
  const parsed = scopeSchema.optional().safeParse(req.query.scope);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid scope" });
    return;
  }
  const scope: BriefingScope = parsed.data ?? "full";
  const briefing = await buildDailyBriefing(req.userId, { scope });
  // Fire-and-forget: refresh predictions whenever the user pulls their briefing.
  runPredictionsSilent(req.userId);
  res.json(briefing);
});

export default router;
