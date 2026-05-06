/**
 * Universal command endpoint for native Siri / App Intents.
 *
 * POST /api/commands/execute
 *   body: { text, deviceId?, intentHint?, source? }
 *
 * Acts as a stable alias on top of the voice master so iOS App Intents and
 * other native shells have a single, well-known surface to call.
 */
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import { executeVoiceCommand } from "../services/voice/voiceMasterService";

const router: IRouter = Router();

const executeSchema = z.object({
  text: z.string().min(1).max(2000),
  deviceId: z.string().min(1).max(128).optional(),
  intentHint: z.string().min(1).max(64).optional(),
  source: z.enum(["siri", "mobile", "web", "ai", "system"]).optional(),
});

router.post("/commands/execute", requireAuth, async (req, res) => {
  const parsed = executeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const userId = (req as AuthRequest).userId;
  try {
    const result = await executeVoiceCommand({
      userId,
      text: parsed.data.text,
      source: parsed.data.source ?? "siri",
      contextHint: parsed.data.intentHint
        ? `intentHint=${parsed.data.intentHint}; deviceId=${parsed.data.deviceId ?? "unknown"}`
        : parsed.data.deviceId
          ? `deviceId=${parsed.data.deviceId}`
          : null,
    });
    // Stable canonical id field for App Intents to deep-link to a follow-up
    // surface. Shape kept compatible with VoiceCommandResponse.
    res.json({
      id: result.captureId,
      ...result,
    });
  } catch (err) {
    req.log.error({ err }, "commands.execute failed");
    res.status(500).json({ error: "CommandFailed", message: "Command failed to execute." });
  }
});

export default router;
