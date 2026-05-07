/**
 * Top-level orchestrator. Capture → classify → route → execute → audit.
 */
import { db, voiceCapturesTable } from "@workspace/db";
import { and, desc, eq, isNull } from "drizzle-orm";
import { createVoiceCapture, logVoiceAction, updateCaptureIntent, updateCaptureStatus, type VoiceSource } from "./voiceAuditService";
import { routeCommand } from "./commandRouterService";
import type { ExecutionResult } from "./actionExecutionService";
import { type Intent } from "./siriCommandService";

export interface ExecuteVoiceCommandInput {
  userId: string;
  text: string;
  source?: VoiceSource;
  contextHint?: string | null;
}

export interface ExecuteVoiceCommandResult {
  captureId: string;
  intent: Intent;
  status: ExecutionResult["status"];
  spokenReply: string;
  objectType?: string | null;
  objectId?: string | null;
  deepLink?: string | null;
  data?: Record<string, unknown> | null;
}

export async function executeVoiceCommand(input: ExecuteVoiceCommandInput): Promise<ExecuteVoiceCommandResult> {
  const text = input.text.trim();

  // 1) Persist the raw capture immediately so we never lose it.
  const capture = await createVoiceCapture({
    userId: input.userId,
    transcript: text,
    source: input.source ?? "siri",
  });

  // 2-4) Classify + execute, ALWAYS audit (even on upstream failure).
  try {
    const { classified, execution } = await routeCommand(input.userId, text);
    await updateCaptureIntent(capture.id, classified.intent, classified.confidence);
    if (execution.status === "needs_confirmation") {
      await updateCaptureStatus(capture.id, "needs_confirmation");
    }
    await logVoiceAction({
      userId: input.userId,
      captureId: capture.id,
      intent: classified.intent,
      status: execution.status,
      objectType: execution.objectType,
      objectId: execution.objectId,
      data: { confidence: classified.confidence, contextHint: input.contextHint, ...execution.data },
      source: input.source,
    });

    return {
      captureId: capture.id,
      intent: classified.intent,
      status: execution.status,
      spokenReply: execution.spokenReply,
      objectType: execution.objectType ?? null,
      objectId: execution.objectId ?? null,
      deepLink: execution.deepLink ?? null,
      data: execution.data ?? null,
    };
  } catch (err) {
    // Persist a failure audit so every command is accounted for, even when
    // OpenAI / domain services are down.
    const message = err instanceof Error ? err.message : String(err);
    try {
      await updateCaptureIntent(capture.id, "unknown", 0);
      await logVoiceAction({
        userId: input.userId,
        captureId: capture.id,
        intent: "unknown",
        status: "error",
        data: { contextHint: input.contextHint, error: message },
        source: input.source,
      });
    } catch {
      /* swallow — best-effort audit */
    }
    return {
      captureId: capture.id,
      intent: "unknown",
      status: "error",
      spokenReply: "Something went wrong while handling that command.",
      objectType: null,
      objectId: null,
      deepLink: null,
      data: { error: message },
    };
  }
}

export async function listRecentCaptures(userId: string, limit = 20) {
  return db
    .select({
      id: voiceCapturesTable.id,
      transcript: voiceCapturesTable.transcript,
      intent: voiceCapturesTable.intent,
      capturedAt: voiceCapturesTable.capturedAt,
    })
    .from(voiceCapturesTable)
    .where(and(eq(voiceCapturesTable.userId, userId), isNull(voiceCapturesTable.deletedAt)))
    .orderBy(desc(voiceCapturesTable.capturedAt))
    .limit(Math.min(limit, 100));
}
