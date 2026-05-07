/**
 * Phase 20A — Predictive Assistant cache.
 *
 * Each row is a single active prediction surfaced to the user. The dedup key
 * (per-user) lets predictors run idempotently — re-running a predictor for
 * the same situation refreshes `expiresAt` instead of creating duplicates.
 *
 * Source enum values (from syncCols) used by predictors:
 *   - "ai"     — produced by a heuristic/predictor service
 *   - "system" — produced by a background sweep
 */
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
import { softDeleteCol, syncCols } from "./_common";
import { usersTable } from "./users";

export const PREDICTION_KINDS = [
  "forgotten_grocery",
  "pantry_depletion",
  "lateness",
  "schedule_conflict",
  "missing_meal_plan",
] as const;
export type PredictionKind = (typeof PREDICTION_KINDS)[number];

export const PREDICTION_SEVERITIES = ["info", "warn", "critical"] as const;
export type PredictionSeverity = (typeof PREDICTION_SEVERITIES)[number];

export const predictionsTable = pgTable(
  "predictions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    kind: varchar("kind", { length: 48 }).notNull(),
    severity: varchar("severity", { length: 16 }).notNull().default("info"),
    title: text("title").notNull(),
    body: text("body"),
    /** Free-form structured payload (predictor-specific). */
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    /** Array of {label, kind, deepLink?, intent?} the UI/voice surface can present. */
    suggestedActions: jsonb("suggested_actions").$type<
      Array<{
        label: string;
        kind: string;
        deepLink?: string;
        intent?: string;
        payload?: Record<string, unknown>;
      }>
    >(),
    linkedObjectType: varchar("linked_object_type", { length: 64 }),
    linkedObjectId: varchar("linked_object_id", { length: 255 }),
    /** Per-user dedup key — `${kind}:${stableSlug}`. Repeating a predictor refreshes the row. */
    dedupKey: varchar("dedup_key", { length: 255 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
    /** Monotonic-ish score for ordering; predictor-defined. */
    score: integer("score").notNull().default(0),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("predictions_user_idx").on(t.userId),
    index("predictions_kind_idx").on(t.kind),
    index("predictions_dismissed_idx").on(t.dismissedAt),
    index("predictions_expires_idx").on(t.expiresAt),
    index("predictions_user_kind_idx").on(t.userId, t.kind),
    uniqueIndex("predictions_user_dedup_uidx").on(t.userId, t.dedupKey),
    index("predictions_updated_idx").on(t.updatedAt),
    index("predictions_sync_idx").on(t.syncVersion),
    index("predictions_deleted_idx").on(t.deletedAt),
    index("predictions_status_idx").on(t.status),
    index("predictions_source_idx").on(t.source),
  ],
);

export const insertPredictionSchema = createInsertSchema(predictionsTable);
export const selectPredictionSchema = createSelectSchema(predictionsTable);
export type Prediction = typeof predictionsTable.$inferSelect;
export type InsertPrediction = typeof predictionsTable.$inferInsert;
