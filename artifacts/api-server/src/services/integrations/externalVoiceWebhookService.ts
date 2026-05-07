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
 *   3. ALWAYS append a row to `external_voice_command_logs` — even on failure —
 *      so we have an audit trail.
 *   4. On success, route through `executeVoiceCommand({source:"google"})`. The
 *      master persists the VoiceCapture, runs the master command router, and
 *      writes the standard voice audit row. Sync envelope on the capture
 *      propagates to web + mobile.
 *   5. Patch the log row with voiceCaptureId, executedIntent, and status.
 */
import { db } from "@workspace/db";
import {
  externalVoiceCommandLogsTable,
  type ExternalVoiceIntegration,
} from "@workspace/db/schema";
import { eq } from "drizzle-orm";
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
  | "mismatch";

export interface ExternalCommandFailure {
  ok: false;
  status: 401 | 403 | 422;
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

async function writeLog(params: {
  userId: string | null;
  integrationId: string | null;
  provider: string;
  sourceLabel: string;
  rawText: string;
  requestId: string | null;
  ipAddress: string | null;
  signatureValid: boolean;
  errorMessage: string | null;
}): Promise<string> {
  const [row] = await db
    .insert(externalVoiceCommandLogsTable)
    .values({
      userId: params.userId,
      integrationId: params.integrationId,
      provider: params.provider,
      sourceLabel: params.sourceLabel,
      rawText: params.rawText,
      requestId: params.requestId,
      ipAddress: params.ipAddress,
      signatureValid: params.signatureValid ? 1 : 0,
      errorMessage: params.errorMessage,
      source: "google",
      status: params.signatureValid ? "received" : "rejected",
    })
    .returning({ id: externalVoiceCommandLogsTable.id });
  return row.id;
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
    const logId = await writeLog({
      userId: null,
      integrationId: null,
      provider: req.provider,
      sourceLabel: req.sourceLabel,
      rawText: req.text,
      requestId: req.requestId ?? null,
      ipAddress: req.ipAddress ?? null,
      signatureValid: false,
      errorMessage: "unknown_account",
    });
    return {
      ok: false,
      status: 401,
      error: "unknown_account",
      message: "Unknown or disconnected account.",
      logId,
    };
  }

  // 2) Provider must match the row.
  if (integration.provider !== req.provider) {
    const logId = await writeLog({
      userId: integration.userId,
      integrationId: integration.id,
      provider: req.provider,
      sourceLabel: req.sourceLabel,
      rawText: req.text,
      requestId: req.requestId ?? null,
      ipAddress: req.ipAddress ?? null,
      signatureValid: false,
      errorMessage: "provider_mismatch",
    });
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
    const logId = await writeLog({
      userId: integration.userId,
      integrationId: integration.id,
      provider: req.provider,
      sourceLabel: req.sourceLabel,
      rawText: req.text,
      requestId: req.requestId ?? null,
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
    return {
      ok: false,
      status: verify.reason === "skew" || verify.reason === "missing_timestamp" ? 422 : 401,
      error: verify.reason,
      message: `Signature verification failed: ${verify.reason}.`,
      logId,
    };
  }

  // 4) Persist log up-front so we can correlate even if execution crashes.
  const logId = await writeLog({
    userId: integration.userId,
    integrationId: integration.id,
    provider: req.provider,
    sourceLabel: req.sourceLabel,
    rawText: req.text,
    requestId: req.requestId ?? null,
    ipAddress: req.ipAddress ?? null,
    signatureValid: true,
    errorMessage: null,
  });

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
