/**
 * Generic external webhook entry point (Phase 13).
 *
 *   POST /api/integrations/webhook/voice-command
 *
 * Used by IFTTT, Zapier, or any other automation platform that proxies a
 * voice/text command to LifeFlow. Same signed-token auth as the Google Home
 * webhook — just with provider="ifttt"|"zapier" so we can attribute usage.
 */
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { processExternalCommand } from "../services/integrations/externalVoiceWebhookService";

const router: IRouter = Router();

const HEADER_ACCOUNT = "x-lifeflow-account";
const HEADER_TIMESTAMP = "x-lifeflow-timestamp";
const HEADER_SIGNATURE = "x-lifeflow-signature";
const HEADER_REQUEST_ID = "x-lifeflow-request-id";

const bodySchema = z.object({
  provider: z.enum(["ifttt", "zapier"]),
  text: z.string().min(1).max(2000),
  sourceLabel: z.string().min(1).max(64).optional(),
  accountLinkToken: z.string().min(8).max(128).optional(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  signature: z.string().min(8).max(256).optional(),
  requestId: z.string().min(1).max(128).optional(),
});

function pickHeader(req: import("express").Request, name: string): string | undefined {
  const raw = req.headers[name];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : undefined;
}

router.post("/integrations/webhook/voice-command", async (req, res) => {
  const parsed = bodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const accountLinkToken = pickHeader(req, HEADER_ACCOUNT) ?? parsed.data.accountLinkToken;
  const timestamp = pickHeader(req, HEADER_TIMESTAMP) ?? parsed.data.timestamp;
  const signature = pickHeader(req, HEADER_SIGNATURE) ?? parsed.data.signature;
  const requestId = pickHeader(req, HEADER_REQUEST_ID) ?? parsed.data.requestId ?? null;

  if (!accountLinkToken) {
    res.status(401).json({ error: "Unauthorized", message: "Missing account link token." });
    return;
  }

  const outcome = await processExternalCommand({
    provider: parsed.data.provider,
    sourceLabel: parsed.data.sourceLabel ?? parsed.data.provider,
    accountLinkToken,
    text: parsed.data.text,
    timestamp,
    signature,
    requestId,
    ipAddress: req.ip ?? null,
  });

  if (!outcome.ok) {
    res.status(outcome.status).json({ error: outcome.error, message: outcome.message, logId: outcome.logId });
    return;
  }

  const { result } = outcome;
  res.json({
    captureId: result.captureId,
    intent: result.intent,
    status: result.status,
    spokenReply: result.spokenReply,
    deepLink: result.deepLink ?? null,
    objectType: result.objectType ?? null,
    objectId: result.objectId ?? null,
    logId: outcome.logId,
  });
});

export default router;
