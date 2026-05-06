import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { executeVoiceCommand, listRecentCaptures } from "../services/voice/voiceMasterService";

const router: IRouter = Router();

const commandSchema = z.object({
  text: z.string().min(1).max(2000),
  source: z.enum(["siri", "mobile", "web", "ai", "system"]).optional(),
  contextHint: z.string().max(256).nullish(),
});

router.post("/voice/command", requireAuth, async (req, res) => {
  const parsed = commandSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const userId = (req as AuthRequest).userId;
  try {
    const result = await executeVoiceCommand({
      userId,
      text: parsed.data.text,
      source: parsed.data.source,
      contextHint: parsed.data.contextHint ?? null,
    });
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "voice command failed");
    res.status(500).json({ error: "VoiceCommandFailed", message: "Command failed to execute." });
  }
});

const capturesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

router.get("/voice/captures", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = capturesQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const captures = await listRecentCaptures(userId, parsed.data.limit ?? 20);
  res.json({ captures });
});

export default router;
