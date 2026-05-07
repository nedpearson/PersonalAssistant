/**
 * Phase 20A — Executive Orchestrator audit log.
 *
 * Every call to `runOrchestration` writes one row here. This is the
 * "what did the orchestrator decide and why" record — used to debug
 * suggestions and to power the /orchestrator/snapshot history view.
 *
 * No new state lives here — predictions live in `predictions`, notifications
 * live in `notifications`, etc. This table is append-only audit.
 */
import {
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { sourceEnum } from "./_common";
import { usersTable } from "./users";

export const ORCHESTRATION_TRIGGERS = [
  "running_late",
  "morning_kickoff",
  "post_event_arrival",
  "whats_my_situation",
  "optimize_my_day",
] as const;
export type OrchestrationTrigger = (typeof ORCHESTRATION_TRIGGERS)[number];

export const orchestrationSituationsTable = pgTable(
  "orchestration_situations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    trigger: varchar("trigger", { length: 48 }).notNull(),
    /** Original voice/text input that produced this situation, if any. */
    text: text("text"),
    /** Short human-readable summary the voice layer used. */
    contextSummary: text("context_summary"),
    spokenReply: text("spoken_reply"),
    deepLink: text("deep_link"),
    /** Snapshot of suggested actions returned to the caller (jsonb array). */
    suggestedActions: jsonb("suggested_actions").$type<
      Array<{
        label: string;
        kind: string;
        deepLink?: string;
        intent?: string;
        payload?: Record<string, unknown>;
      }>
    >(),
    /** Predictor-style structured snapshot of the situation (counts, ids). */
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    source: sourceEnum("source").notNull().default("system"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("orchestration_user_idx").on(t.userId),
    index("orchestration_trigger_idx").on(t.trigger),
    index("orchestration_created_idx").on(t.createdAt),
    index("orchestration_source_idx").on(t.source),
  ],
);

export const insertOrchestrationSituationSchema = createInsertSchema(
  orchestrationSituationsTable,
);
export const selectOrchestrationSituationSchema = createSelectSchema(
  orchestrationSituationsTable,
);
export type OrchestrationSituation =
  typeof orchestrationSituationsTable.$inferSelect;
export type InsertOrchestrationSituation =
  typeof orchestrationSituationsTable.$inferInsert;
