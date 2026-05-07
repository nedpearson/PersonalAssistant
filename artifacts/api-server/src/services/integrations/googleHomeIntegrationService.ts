/**
 * Google Home / Assistant / Gemini integration management (Phase 13).
 *
 * Owns per-user (provider="google_home") rows in `external_voice_integrations`.
 * Linking generates a fresh `accountLinkToken` and `signingSecret`; both are
 * returned ONCE (at link/rotation time) so the user can paste them into the
 * Assistant routine / IFTTT applet that proxies commands to our webhook.
 *
 * `getStatus` deliberately does NOT return the signingSecret after initial
 * setup. If a user needs the secret again they must call `linkAccount` to
 * rotate credentials — this limits the blast radius of a stolen bearer token
 * since an attacker cannot silently retrieve an existing secret and persist it
 * as a long-lived backdoor.
 */
import { db } from "@workspace/db";
import { externalVoiceIntegrationsTable, type ExternalVoiceIntegration } from "@workspace/db/schema";
import { and, eq } from "drizzle-orm";
import {
  generateAccountLinkToken,
  generateSigningSecret,
} from "./webhookAuthService";

export type ExternalProvider = "google_home" | "ifttt" | "zapier";

export interface IntegrationStatus {
  linked: boolean;
  provider: ExternalProvider;
  accountLinkToken: string | null;
  /**
   * signingSecret is ONLY populated by `linkAccount` (initial setup or rotation).
   * `getStatus` always returns null here to prevent secret retrieval via a
   * stolen bearer token — callers who need the secret again must rotate via
   * `linkAccount`.
   */
  signingSecret: string | null;
  linkedAt: Date | null;
  lastUsedAt: Date | null;
  status: string | null;
}

async function getRow(userId: string, provider: ExternalProvider): Promise<ExternalVoiceIntegration | null> {
  const [row] = await db
    .select()
    .from(externalVoiceIntegrationsTable)
    .where(
      and(
        eq(externalVoiceIntegrationsTable.userId, userId),
        eq(externalVoiceIntegrationsTable.provider, provider),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function getStatus(userId: string, provider: ExternalProvider = "google_home"): Promise<IntegrationStatus> {
  const row = await getRow(userId, provider);
  if (!row || row.status !== "active") {
    return {
      linked: false,
      provider,
      accountLinkToken: null,
      signingSecret: null,
      linkedAt: null,
      lastUsedAt: null,
      status: row?.status ?? null,
    };
  }
  return {
    linked: true,
    provider,
    accountLinkToken: row.accountLinkToken,
    // signingSecret is intentionally withheld — only returned at link/rotation
    // time so a stolen bearer token cannot be used to harvest a persistent
    // webhook credential.
    signingSecret: null,
    linkedAt: row.linkedAt,
    lastUsedAt: row.lastUsedAt,
    status: row.status,
  };
}

export async function linkAccount(
  userId: string,
  provider: ExternalProvider = "google_home",
  source: "web" | "mobile" | "siri" | "ai" | "google" | "system" = "web",
): Promise<IntegrationStatus> {
  const accountLinkToken = generateAccountLinkToken();
  const signingSecret = generateSigningSecret();
  const now = new Date();

  // Atomic upsert on the (user_id, provider) unique index. Avoids the race
  // window between SELECT and INSERT/UPDATE that two simultaneous link calls
  // would otherwise hit (would surface as 23505 duplicate key error).
  await db
    .insert(externalVoiceIntegrationsTable)
    .values({
      userId,
      provider,
      accountLinkToken,
      signingSecret,
      linkedAt: now,
      status: "active",
      source,
    })
    .onConflictDoUpdate({
      target: [externalVoiceIntegrationsTable.userId, externalVoiceIntegrationsTable.provider],
      set: {
        accountLinkToken,
        signingSecret,
        linkedAt: now,
        status: "active",
        updatedAt: now,
        source,
      },
    });

  return {
    linked: true,
    provider,
    accountLinkToken,
    signingSecret,
    linkedAt: now,
    lastUsedAt: null,
    status: "active",
  };
}

export async function unlinkAccount(
  userId: string,
  provider: ExternalProvider = "google_home",
): Promise<{ unlinked: boolean }> {
  const existing = await getRow(userId, provider);
  if (!existing) return { unlinked: false };
  await db
    .update(externalVoiceIntegrationsTable)
    .set({ status: "disconnected", updatedAt: new Date() })
    .where(eq(externalVoiceIntegrationsTable.id, existing.id));
  return { unlinked: true };
}

/**
 * Disconnect ALL external voice integrations for a user across every provider.
 *
 * Called automatically when a user changes their password (which revokes all
 * auth sessions). This severs any webhook backdoor that an attacker may have
 * created with a temporarily stolen bearer token, since webhook credentials are
 * independent of the bearer-token auth flow and would otherwise survive session
 * revocation.
 */
export async function disconnectAllForUser(userId: string): Promise<void> {
  await db
    .update(externalVoiceIntegrationsTable)
    .set({ status: "disconnected", updatedAt: new Date() })
    .where(
      and(
        eq(externalVoiceIntegrationsTable.userId, userId),
        eq(externalVoiceIntegrationsTable.status, "active"),
      ),
    );
}

export async function findActiveByAccountLinkToken(
  accountLinkToken: string,
): Promise<ExternalVoiceIntegration | null> {
  const [row] = await db
    .select()
    .from(externalVoiceIntegrationsTable)
    .where(eq(externalVoiceIntegrationsTable.accountLinkToken, accountLinkToken))
    .limit(1);
  if (!row || row.status !== "active") return null;
  return row;
}

export async function touchLastUsed(integrationId: string): Promise<void> {
  await db
    .update(externalVoiceIntegrationsTable)
    .set({ lastUsedAt: new Date(), updatedAt: new Date() })
    .where(eq(externalVoiceIntegrationsTable.id, integrationId));
}
