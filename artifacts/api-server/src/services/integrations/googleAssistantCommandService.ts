/**
 * Thin Google Assistant adapter (Phase 13).
 *
 * Google Assistant / Google Home / Gemini routines (and the IFTTT applets that
 * proxy them) all funnel into the same external webhook pipeline. This module
 * exists to make intent crystal clear at the call site and to give us a hook
 * for any Google-specific normalization later (e.g. stripping "tell LifeFlow"
 * prefixes, correcting common Assistant ASR substitutions).
 */
import {
  processExternalCommand,
  type ExternalCommandOutcome,
  type ExternalCommandRequest,
} from "./externalVoiceWebhookService";

const PREFIX_RE =
  /^\s*(hey google[,]?\s+)?(tell|ask)\s+lifeflow(\s+(to|that))?[,:\s]+/i;

export function normalizeAssistantText(text: string): string {
  const stripped = text.replace(PREFIX_RE, "").trim();
  return stripped.length ? stripped : text.trim();
}

export interface AssistantCommandInput
  extends Omit<ExternalCommandRequest, "provider" | "sourceLabel" | "text"> {
  text: string;
  sourceLabel?: string;
}

export async function handleGoogleAssistantCommand(
  input: AssistantCommandInput,
): Promise<ExternalCommandOutcome> {
  return processExternalCommand({
    accountLinkToken: input.accountLinkToken,
    text: normalizeAssistantText(input.text),
    timestamp: input.timestamp,
    signature: input.signature,
    requestId: input.requestId ?? null,
    ipAddress: input.ipAddress ?? null,
    provider: "google_home",
    sourceLabel: input.sourceLabel ?? "google_assistant",
  });
}
