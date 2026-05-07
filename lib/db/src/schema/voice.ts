import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const voiceCapturesTable = pgTable(
  "voice_captures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    transcript: text("transcript").notNull(),
    audioUrl: text("audio_url"),
    durationMs: integer("duration_ms"),
    confidence: doublePrecision("confidence"),
    intent: varchar("intent", { length: 64 }),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("voice_captures_user_idx").on(t.userId),
    index("voice_captures_intent_idx").on(t.intent),
    index("voice_captures_captured_idx").on(t.capturedAt),
    index("voice_captures_updated_idx").on(t.updatedAt),
    index("voice_captures_sync_idx").on(t.syncVersion),
    index("voice_captures_deleted_idx").on(t.deletedAt),
    index("voice_captures_status_idx").on(t.status),
    index("voice_captures_source_idx").on(t.source),
  ],
);

export const voiceCorrectionsTable = pgTable(
  "voice_corrections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    captureId: uuid("capture_id")
      .notNull()
      .references(() => voiceCapturesTable.id, { onDelete: "cascade" }),
    originalText: text("original_text").notNull(),
    correctedText: text("corrected_text").notNull(),
    correctionType: varchar("correction_type", { length: 32 }).notNull().default("manual"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("voice_corrections_user_idx").on(t.userId),
    index("voice_corrections_capture_idx").on(t.captureId),
    index("voice_corrections_updated_idx").on(t.updatedAt),
    index("voice_corrections_sync_idx").on(t.syncVersion),
    index("voice_corrections_deleted_idx").on(t.deletedAt),
    index("voice_corrections_status_idx").on(t.status),
    index("voice_corrections_source_idx").on(t.source),
  ],
);

export const insertVoiceCaptureSchema = createInsertSchema(voiceCapturesTable);
export const selectVoiceCaptureSchema = createSelectSchema(voiceCapturesTable);
export type VoiceCapture = typeof voiceCapturesTable.$inferSelect;
export type InsertVoiceCapture = typeof voiceCapturesTable.$inferInsert;

export const insertVoiceCorrectionSchema = createInsertSchema(voiceCorrectionsTable);
export const selectVoiceCorrectionSchema = createSelectSchema(voiceCorrectionsTable);
export type VoiceCorrection = typeof voiceCorrectionsTable.$inferSelect;
export type InsertVoiceCorrection = typeof voiceCorrectionsTable.$inferInsert;

/**
 * Stateful pending-confirmation records for destructive voice actions.
 * A record is created when a destructive intent fires without a prior pending
 * state. A separate follow-up utterance containing confirmation words claims
 * the record and triggers the stored action. Records expire after 5 minutes.
 */
export const voicePendingConfirmationsTable = pgTable(
  "voice_pending_confirmations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    intent: varchar("intent", { length: 64 }).notNull(),
    objectId: varchar("object_id", { length: 128 }),
    objectType: varchar("object_type", { length: 64 }),
    payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("vpc_expires_idx").on(t.expiresAt),
  ],
);

export type VoicePendingConfirmation = typeof voicePendingConfirmationsTable.$inferSelect;
export type InsertVoicePendingConfirmation = typeof voicePendingConfirmationsTable.$inferInsert;
