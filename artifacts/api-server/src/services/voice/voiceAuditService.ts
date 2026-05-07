import { db, voiceCapturesTable } from "@workspace/db";
import { auditLogService } from "../auditLog";
import type { sourceEnum } from "@workspace/db/schema";
import { recordSyncEventSilent } from "../sync/syncEventService";

type DbSource = (typeof sourceEnum.enumValues)[number];
export type VoiceSource = "siri" | "mobile" | "web" | "ai" | "system" | "google";

const ALLOWED_SOURCES: ReadonlySet<string> = new Set(["siri", "mobile", "web", "ai", "system", "google"]);
function normalizeSource(s?: string): DbSource {
  return (s && ALLOWED_SOURCES.has(s) ? s : "siri") as DbSource;
}

export interface CreateCaptureParams {
  userId: string;
  transcript: string;
  source?: VoiceSource;
  intent?: string | null;
  confidence?: number | null;
}

export async function createVoiceCapture(params: CreateCaptureParams) {
  const [row] = await db
    .insert(voiceCapturesTable)
    .values({
      userId: params.userId,
      transcript: params.transcript,
      intent: params.intent ?? null,
      confidence: params.confidence ?? null,
      source: normalizeSource(params.source),
    })
    .returning();
  if (row) {
    recordSyncEventSilent({
      userId: params.userId,
      objectType: "voice_capture",
      objectId: row.id,
      operation: "create",
      payload: {
        transcript: params.transcript.slice(0, 200),
        intent: params.intent ?? null,
      },
      source: row.source,
    });
  }
  return row;
}

export async function updateCaptureIntent(captureId: string, intent: string, confidence?: number) {
  await db
    .update(voiceCapturesTable)
    .set({ intent, confidence: confidence ?? null, updatedAt: new Date() })
    .where(eqId(captureId));
}

export async function updateCaptureStatus(captureId: string, status: string) {
  await db
    .update(voiceCapturesTable)
    .set({ status, updatedAt: new Date() })
    .where(eqId(captureId));
}

import { eq } from "drizzle-orm";
function eqId(id: string) {
  return eq(voiceCapturesTable.id, id);
}

export async function logVoiceAction(params: {
  userId: string;
  captureId: string;
  intent: string;
  status: string;
  objectType?: string;
  objectId?: string;
  data?: Record<string, unknown>;
  source?: VoiceSource;
}) {
  // Source must be explicit. Never reach into params.data — domain services'
  // execution.data is user/LLM-influenced and could collide with system fields.
  const auditSource = (params.source ?? "siri") as
    | "web"
    | "mobile"
    | "siri"
    | "ai"
    | "google"
    | "doordash"
    | "system";
  await auditLogService.log({
    userId: params.userId,
    action: `voice.${params.intent}.${params.status}`,
    objectType: params.objectType,
    objectId: params.objectId,
    diff: { captureId: params.captureId, ...params.data },
    source: auditSource,
  });
}
