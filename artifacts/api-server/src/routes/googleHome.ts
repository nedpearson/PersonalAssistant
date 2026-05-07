/**
 * Google Home / Assistant / Gemini handoff routes (Phase 13).
 *
 *   POST /api/google-home/command         — public webhook (signed)
 *   GET  /api/google-home/status          — auth (Bearer JWT)
 *   POST /api/google-home/link-account    — auth (Bearer JWT)
 *   POST /api/google-home/unlink-account  — auth (Bearer JWT)
 *
 * Direct Google Home device control is NOT implemented — this is a one-way
 * handoff: Google Assistant routine → our webhook → master command router.
 */
import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import * as ghi from "../services/integrations/googleHomeIntegrationService";
import { handleGoogleAssistantCommand } from "../services/integrations/googleAssistantCommandService";

const router: IRouter = Router();

const HEADER_ACCOUNT = "x-lifeflow-account";
const HEADER_TIMESTAMP = "x-lifeflow-timestamp";
const HEADER_SIGNATURE = "x-lifeflow-signature";
const HEADER_REQUEST_ID = "x-lifeflow-request-id";

const commandBodySchema = z.object({
  text: z.string().min(1).max(2000),
  // Optional fallback fields if the caller can't set custom headers.
  accountLinkToken: z.string().min(8).max(128).optional(),
  timestamp: z.union([z.string(), z.number()]).optional(),
  signature: z.string().min(8).max(256).optional(),
  requestId: z.string().min(1).max(128).optional(),
  sourceLabel: z.string().min(1).max(64).optional(),
});

function pickHeader(req: import("express").Request, name: string): string | undefined {
  const raw = req.headers[name];
  if (Array.isArray(raw)) return raw[0];
  return typeof raw === "string" ? raw : undefined;
}

router.post("/google-home/command", async (req, res) => {
  const parsed = commandBodySchema.safeParse(req.body ?? {});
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

  const outcome = await handleGoogleAssistantCommand({
    accountLinkToken,
    text: parsed.data.text,
    timestamp,
    signature,
    requestId,
    ipAddress: req.ip ?? null,
    sourceLabel: parsed.data.sourceLabel,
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

router.get("/google-home/status", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const status = await ghi.getStatus(userId, "google_home");
  res.json({ status });
});

router.post("/google-home/link-account", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const result = await ghi.linkAccount(userId, "google_home", "web");
  res.status(201).json({ status: result });
});

router.post("/google-home/unlink-account", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const result = await ghi.unlinkAccount(userId, "google_home");
  res.json(result);
});

export default router;
