/**
 * External voice webhook entry point (Phase 13).
 *
 * Shared by:
 *   - googleAssistantCommandService (provider="google_home")
 *   - POST /api/integrations/webhook/voice-command (provider="ifttt"|"zapier")
 *
 * Pipeline:
 *   1. Look up integration by accountLinkToken (must be active).
 *   2. Verify HMAC-SHA256 signature (timestamp anti-replay).
 *   3. Compute a replay nonce as SHA-256(integrationId + "." + timestamp + "." + signature).
 *      All three inputs are authenticated (server-side ID or HMAC-covered fields).
 *      requestId is intentionally excluded — it is unauthenticated and could be
 *      mutated to bypass the unique constraint. Attempt to insert the audit log with
 *      the nonce; a unique-constraint violation means this exact request was already
 *      executed — reject 409 before running any command.
 *   4. On success, route through `executeVoiceCommand({source:"google"})`. The
 *      master persists the VoiceCapture, runs the master command router, and
 *      writes the standard voice audit row. Sync envelope on the capture
 *      propagates to web + mobile.
 *   5. Patch the log row with voiceCaptureId, executedIntent, and status.
 */
import { createHash } from "node:crypto";
import { db } from "@workspace/db";
import {
  externalVoiceCommandLogsTable,
  type ExternalVoiceIntegration,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
import { logger } from "../../lib/logger";
import { auditLogService } from "../auditLog";
import { executeVoiceCommand, type ExecuteVoiceCommandResult } from "../voice/voiceMasterService";
import {
  findActiveByAccountLinkToken,
  touchLastUsed,
} from "./googleHomeIntegrationService";
import { verifyWebhookSignature } from "./webhookAuthService";

export interface ExternalCommandRequest {
  accountLinkToken: string;
  text: string;
  timestamp: string | number | undefined | null;
  signature: string | undefined | null;
  provider: "google_home" | "ifttt" | "zapier";
  sourceLabel: string;
  requestId?: string | null;
  ipAddress?: string | null;
}

export type ExternalCommandError =
  | "unknown_account"
  | "provider_mismatch"
  | "missing_timestamp"
  | "missing_signature"
  | "skew"
  | "mismatch"
  | "replay_detected";

export interface ExternalCommandFailure {
  ok: false;
  status: 401 | 403 | 409 | 422;
  error: ExternalCommandError;
  message: string;
  logId: string;
}

export interface ExternalCommandSuccess {
  ok: true;
  result: ExecuteVoiceCommandResult;
  logId: string;
  integration: { provider: string; sourceLabel: string };
}

export type ExternalCommandOutcome = ExternalCommandSuccess | ExternalCommandFailure;

/**
 * Derive a stable, per-request replay nonce from authenticated data only.
 *
 * The nonce is SHA-256 of `integrationId + "." + timestamp + "." + canonicalSig`
 * where `canonicalSig` is the signature normalized to lowercase hex. This is
 * required because `verifyWebhookSignature` decodes the signature as hex bytes
 * (case-insensitive), meaning `aAbBcC` and `aabbcc` represent the same valid
 * signature and pass verification identically. Without lowercasing, an attacker
 * could replay the exact same request by altering only the casing of the
 * signature string, producing a different nonce that bypasses the unique index.
 *
 * requestId MUST NOT influence the nonce — it is not part of the HMAC-signed
 * payload and an attacker could freely mutate it to generate a fresh nonce
 * string that bypasses the unique constraint.
 *
 * The nonce is scoped to the integration via the DB unique index
 * (integrationId, replayNonce), so the same nonce string across different
 * integrations does not collide.
 */
function deriveReplayNonce(
  integrationId: string,
  timestamp: string | number,
  signature: string,
): string {
  // Round-trip through Buffer bytes to obtain a truly canonical hex string.
  // Even after lowercasing, Node's permissive Buffer.from("hex") parser can
  // accept trailing non-hex junk (e.g. "abcdzz" decodes to the same bytes as
  // "abcd"), so two strings representing the same HMAC bytes could still
  // produce different nonces. Re-encoding from Buffer guarantees that any two
  // signature strings that decode to identical bytes produce the same nonce,
  // regardless of case or padding variations. By this point verifyWebhookSignature
  // has already enforced strict hex — this is defence-in-depth.
  const canonicalSig = Buffer.from(signature.toLowerCase(), "hex").toString("hex");
  return createHash("sha256")
    .update(`${integrationId}.${timestamp}.${canonicalSig}`)
    .digest("hex");
}

async function writeLog(params: {
  userId: string | null;
  integrationId: string | null;
  provider: string;
  sourceLabel: string;
  rawText: string;
  requestId: string | null;
  replayNonce: string | null;
  ipAddress: string | null;
  signatureValid: boolean;
  errorMessage: string | null;
}): Promise<{ id: string; replayConflict: false } | { replayConflict: true }> {
  try {
    const [row] = await db
      .insert(externalVoiceCommandLogsTable)
      .values({
        userId: params.userId,
        integrationId: params.integrationId,
        provider: params.provider,
        sourceLabel: params.sourceLabel,
        rawText: params.rawText,
        requestId: params.requestId,
        replayNonce: params.replayNonce,
        ipAddress: params.ipAddress,
        signatureValid: params.signatureValid ? 1 : 0,
        errorMessage: params.errorMessage,
        source: "google",
        status: params.signatureValid ? "received" : "rejected",
      })
      .returning({ id: externalVoiceCommandLogsTable.id });
    return { id: row.id, replayConflict: false };
  } catch (err: unknown) {
    const code =
      (err as { code?: string })?.code ??
      (err as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505" && params.replayNonce !== null) {
      return { replayConflict: true };
    }
    throw err;
  }
}

async function patchLog(
  logId: string,
  patch: Partial<{
    voiceCaptureId: string;
    executedIntent: string;
    executionStatus: string;
    errorMessage: string;
    status: string;
  }>,
): Promise<void> {
  await db
    .update(externalVoiceCommandLogsTable)
    .set({
      ...patch,
      updatedAt: new Date(),
    })
    .where(eq(externalVoiceCommandLogsTable.id, logId));
}

export async function processExternalCommand(req: ExternalCommandRequest): Promise<ExternalCommandOutcome> {
  // 1) Look up integration.
  const integration: ExternalVoiceIntegration | null = await findActiveByAccountLinkToken(req.accountLinkToken);
  if (!integration) {
    // Do NOT write a DB row for an unknown/invalid token. Writing a persistent
    // log record here allows unauthenticated callers to fill the
    // external_voice_command_logs table with no valid credential — a storage-
    // exhaustion primitive bounded only by the rate limiter. The rate limiter
    // in app.ts already caps the request flood; we add a lightweight app-log
    // entry here for operator visibility without touching the DB.
    logger.warn(
      { provider: req.provider, ip: req.ipAddress ?? null },
      "external_voice.unknown_account rejected",
    );
    return {
      ok: false,
      status: 401,
      error: "unknown_account",
      message: "Unknown or disconnected account.",
      logId: "none",
    };
  }

  // 2) Provider must match the row.
  if (integration.provider !== req.provider) {
    const result = await writeLog({
      userId: integration.userId,
      integrationId: integration.id,
      provider: req.provider,
      sourceLabel: req.sourceLabel,
      rawText: req.text,
      requestId: req.requestId ?? null,
      replayNonce: null,
      ipAddress: req.ipAddress ?? null,
      signatureValid: false,
      errorMessage: "provider_mismatch",
    });
    const logId = result.replayConflict ? "unknown" : result.id;
    return {
      ok: false,
      status: 403,
      error: "provider_mismatch",
      message: "Account is linked to a different provider.",
      logId,
    };
  }

  // 3) Verify signature.
  const verify = verifyWebhookSignature({
    signingSecret: integration.signingSecret,
    accountLinkToken: integration.accountLinkToken,
    text: req.text,
    timestamp: req.timestamp,
    signature: req.signature,
  });
  if (!verify.ok) {
    const result = await writeLog({
      userId: integration.userId,
      integrationId: integration.id,
      provider: req.provider,
      sourceLabel: req.sourceLabel,
      rawText: req.text,
      requestId: req.requestId ?? null,
      replayNonce: null,
      ipAddress: req.ipAddress ?? null,
      signatureValid: false,
      errorMessage: verify.reason,
    });
    await auditLogService.log({
      userId: integration.userId,
      action: `external_voice.${req.provider}.signature_failed`,
      diff: { reason: verify.reason, requestId: req.requestId ?? null },
      source: "google",
      ip: req.ipAddress ?? undefined,
    });
    const logId = result.replayConflict ? "unknown" : result.id;
    return {
      ok: false,
      status: verify.reason === "skew" || verify.reason === "missing_timestamp" ? 422 : 401,
      error: verify.reason,
      message: `Signature verification failed: ${verify.reason}.`,
      logId,
    };
  }

  // 4) Compute replay nonce and attempt to persist the audit log.
  //    A unique-constraint violation on (integrationId, replayNonce) means
  //    this exact request has already been executed — reject it immediately.
  //
  //    At-most-once semantics: the nonce is committed BEFORE the voice command
  //    runs. This guarantees no duplicate execution, but has one known operator
  //    concern: if the server crashes between the log INSERT and the end of
  //    executeVoiceCommand, the identical request cannot be retried (it will
  //    receive 409 "replay_detected"). This is the correct tradeoff for security
  //    — the alternative (nonce committed after execution) would allow true
  //    replay attacks on the crash window. Operators recovering from a mid-flight
  //    crash should re-issue the command with a new timestamp+signature pair,
  //    which produces a fresh nonce.
  const ts = typeof req.timestamp === "number" ? req.timestamp : Number(req.timestamp);
  const sig = req.signature as string;
  // Nonce is derived from authenticated fields only — requestId is NOT included
  // because it is unauthenticated and could be mutated by an attacker to
  // generate a fresh nonce string that bypasses the unique constraint.
  const replayNonce = deriveReplayNonce(integration.id, ts, sig);

  const logResult = await writeLog({
    userId: integration.userId,
    integrationId: integration.id,
    provider: req.provider,
    sourceLabel: req.sourceLabel,
    rawText: req.text,
    requestId: req.requestId ?? null,
    replayNonce,
    ipAddress: req.ipAddress ?? null,
    signatureValid: true,
    errorMessage: null,
  });

  if (logResult.replayConflict) {
    await auditLogService.log({
      userId: integration.userId,
      action: `external_voice.${req.provider}.replay_rejected`,
      diff: { requestId: req.requestId ?? null, replayNonce },
      source: "google",
      ip: req.ipAddress ?? undefined,
    });
    // logId is prefixed with "nonce:" to distinguish it from a regular UUID
    // audit-log row ID — no database row was inserted for this replay attempt.
    return {
      ok: false,
      status: 409,
      error: "replay_detected",
      message: "This request has already been processed. Duplicate submissions are not allowed.",
      logId: `nonce:${replayNonce}`,
    };
  }

  const logId = logResult.id;

  // 5) Run through master command router. Source = "google" so audit/sync
  //    correctly attribute the action to the external integration.
  const result = await executeVoiceCommand({
    userId: integration.userId,
    text: req.text,
    source: "google",
    contextHint: `provider=${req.provider}; sourceLabel=${req.sourceLabel}; requestId=${req.requestId ?? "none"}`,
  });

  await patchLog(logId, {
    voiceCaptureId: result.captureId,
    executedIntent: result.intent,
    executionStatus: result.status,
    status: result.status === "error" ? "errored" : "executed",
  });

  await touchLastUsed(integration.id);

  await auditLogService.log({
    userId: integration.userId,
    action: `external_voice.${req.provider}.${result.intent}.${result.status}`,
    objectType: "voice_capture",
    objectId: result.captureId,
    diff: {
      sourceLabel: req.sourceLabel,
      requestId: req.requestId ?? null,
      logId,
      deepLink: result.deepLink ?? null,
    },
    source: "google",
    ip: req.ipAddress ?? undefined,
  });

  return {
    ok: true,
    result,
    logId,
    integration: { provider: integration.provider, sourceLabel: req.sourceLabel },
  };
}
