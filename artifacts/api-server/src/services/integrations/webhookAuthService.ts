/**
 * Per-user signed-webhook authentication (Phase 13).
 *
 * Used by the Google Home / Assistant / Gemini handoff and the IFTTT/Zapier
 * fallback. Callers send three headers (or equivalent body fields):
 *   x-lifeflow-account   = <accountLinkToken>
 *   x-lifeflow-timestamp = <unix seconds>
 *   x-lifeflow-signature = hex(hmac_sha256(signingSecret,
 *                                           `${timestamp}.${accountLinkToken}.${text}`))
 *
 * We deliberately sign a canonical string (not the raw HTTP body) so IFTTT /
 * Zapier "custom code" steps can compute it without knowing how Express
 * canonicalizes JSON. Replay protection: timestamp must be within `maxSkewSeconds`.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const DEFAULT_MAX_SKEW_SECONDS = 300;

export function generateAccountLinkToken(): string {
  return randomBytes(24).toString("base64url");
}

export function generateSigningSecret(): string {
  return randomBytes(32).toString("hex");
}

export function computeSignature(
  signingSecret: string,
  timestamp: string | number,
  accountLinkToken: string,
  text: string,
): string {
  const payload = `${timestamp}.${accountLinkToken}.${text}`;
  return createHmac("sha256", signingSecret).update(payload).digest("hex");
}

export interface VerifyParams {
  signingSecret: string;
  accountLinkToken: string;
  text: string;
  timestamp: string | number | undefined | null;
  signature: string | undefined | null;
  maxSkewSeconds?: number;
  now?: number;
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "missing_timestamp" | "missing_signature" | "skew" | "mismatch" };

export function verifyWebhookSignature(params: VerifyParams): VerifyResult {
  const { signingSecret, accountLinkToken, text, timestamp, signature } = params;
  if (timestamp === undefined || timestamp === null || timestamp === "") {
    return { ok: false, reason: "missing_timestamp" };
  }
  if (!signature) {
    return { ok: false, reason: "missing_signature" };
  }

  const ts = typeof timestamp === "number" ? timestamp : Number(timestamp);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: "missing_timestamp" };
  }

  const nowSec = Math.floor((params.now ?? Date.now()) / 1000);
  const maxSkew = params.maxSkewSeconds ?? DEFAULT_MAX_SKEW_SECONDS;
  if (Math.abs(nowSec - ts) > maxSkew) {
    return { ok: false, reason: "skew" };
  }

  const expected = computeSignature(signingSecret, ts, accountLinkToken, text);
  const a = Buffer.from(expected, "hex");
  let b: Buffer;
  try {
    b = Buffer.from(signature, "hex");
  } catch {
    return { ok: false, reason: "mismatch" };
  }
  if (a.length !== b.length) return { ok: false, reason: "mismatch" };
  return timingSafeEqual(a, b) ? { ok: true } : { ok: false, reason: "mismatch" };
}
