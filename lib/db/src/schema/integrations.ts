import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { syncCols } from "./_common";
import { usersTable } from "./users";

export const integrationHealthTable = pgTable(
  "integration_health",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => usersTable.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 64 }).notNull(),
    healthStatus: varchar("health_status", { length: 16 }).notNull().default("unknown"),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastErrorMessage: text("last_error_message"),
    diagnostics: jsonb("diagnostics").$type<Record<string, unknown>>(),
    ...syncCols,
  },
  (t) => [
    uniqueIndex("integration_health_user_provider_unique").on(t.userId, t.provider),
    index("integration_health_user_idx").on(t.userId),
    index("integration_health_provider_idx").on(t.provider),
    index("integration_health_health_status_idx").on(t.healthStatus),
    index("integration_health_status_idx").on(t.status),
    index("integration_health_updated_idx").on(t.updatedAt),
    index("integration_health_sync_idx").on(t.syncVersion),
    index("integration_health_source_idx").on(t.source),
  ],
);

export const insertIntegrationHealthSchema = createInsertSchema(integrationHealthTable);
export const selectIntegrationHealthSchema = createSelectSchema(integrationHealthTable);
export type IntegrationHealth = typeof integrationHealthTable.$inferSelect;
export type InsertIntegrationHealth = typeof integrationHealthTable.$inferInsert;

/**
 * External voice integrations (Phase 13).
 *
 * One row per (user, provider). Provider is one of:
 *   - "google_home" — Google Assistant / Google Home / Gemini handoff
 *   - "ifttt"       — IFTTT webhook fallback
 *   - "zapier"      — Zapier webhook fallback
 *
 * Webhook callers authenticate by sending the user's `accountLinkToken` plus an
 * HMAC-SHA256 signature (using `signingSecret`) over `${timestamp}.${accountLinkToken}.${text}`.
 * No Bearer token is required on the webhook surface — the per-user secret IS
 * the auth.
 */
export const externalVoiceIntegrationsTable = pgTable(
  "external_voice_integrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    accountLinkToken: text("account_link_token").notNull(),
    signingSecret: text("signing_secret").notNull(),
    linkedAt: timestamp("linked_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    ...syncCols,
  },
  (t) => [
    uniqueIndex("ext_voice_int_user_provider_uq").on(t.userId, t.provider),
    uniqueIndex("ext_voice_int_token_uq").on(t.accountLinkToken),
    index("ext_voice_int_provider_idx").on(t.provider),
    index("ext_voice_int_status_idx").on(t.status),
  ],
);

export const insertExternalVoiceIntegrationSchema = createInsertSchema(externalVoiceIntegrationsTable);
export const selectExternalVoiceIntegrationSchema = createSelectSchema(externalVoiceIntegrationsTable);
export type ExternalVoiceIntegration = typeof externalVoiceIntegrationsTable.$inferSelect;
export type InsertExternalVoiceIntegration = typeof externalVoiceIntegrationsTable.$inferInsert;

/**
 * Append-only audit log for every external voice command we receive,
 * regardless of whether the signature verified or the command executed.
 *
 * `voiceCaptureId` is intentionally NOT a hard FK (mirrors the pattern used by
 * calendar_events.familyMemberId) — enforce in app code.
 */
export const externalVoiceCommandLogsTable = pgTable(
  "external_voice_command_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    integrationId: uuid("integration_id"),
    provider: varchar("provider", { length: 32 }).notNull(),
    sourceLabel: varchar("source_label", { length: 64 }).notNull(),
    rawText: text("raw_text").notNull(),
    requestId: varchar("request_id", { length: 128 }),
    /**
     * Replay-protection nonce. Set on every successfully-authenticated request.
     * Always derived as SHA-256("integrationId.timestamp.signature") — all three
     * values are either server-authoritative (integrationId) or covered by the
     * HMAC verification step (timestamp, signature). requestId is deliberately
     * excluded: it is not part of the signed payload and an attacker could freely
     * mutate it to produce a fresh nonce string that bypasses the unique index.
     * The (integrationId, replayNonce) unique index rejects duplicate submissions
     * within the timestamp skew window, preventing the same signed request from
     * being executed more than once.
     */
    replayNonce: varchar("replay_nonce", { length: 128 }),
    signatureValid: integer("signature_valid").notNull().default(0),
    voiceCaptureId: uuid("voice_capture_id"),
    executedIntent: varchar("executed_intent", { length: 64 }),
    executionStatus: varchar("execution_status", { length: 32 }),
    errorMessage: text("error_message"),
    ipAddress: varchar("ip_address", { length: 64 }),
    receivedAt: timestamp("received_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...syncCols,
  },
  (t) => [
    index("ext_voice_log_user_idx").on(t.userId),
    index("ext_voice_log_integration_idx").on(t.integrationId),
    index("ext_voice_log_provider_idx").on(t.provider),
    index("ext_voice_log_received_idx").on(t.receivedAt),
    uniqueIndex("ext_voice_log_replay_nonce_uq").on(t.integrationId, t.replayNonce),
  ],
);

export const insertExternalVoiceCommandLogSchema = createInsertSchema(externalVoiceCommandLogsTable);
export const selectExternalVoiceCommandLogSchema = createSelectSchema(externalVoiceCommandLogsTable);
export type ExternalVoiceCommandLog = typeof externalVoiceCommandLogsTable.$inferSelect;
export type InsertExternalVoiceCommandLog = typeof externalVoiceCommandLogsTable.$inferInsert;
