import {
  boolean,
  index,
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

export const automationRulesTable = pgTable(
  "automation_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    triggerType: varchar("trigger_type", { length: 64 }).notNull(),
    triggerConfig: jsonb("trigger_config").$type<Record<string, unknown>>(),
    actionType: varchar("action_type", { length: 64 }).notNull(),
    actionConfig: jsonb("action_config").$type<Record<string, unknown>>(),
    enabled: boolean("enabled").notNull().default(true),
    lastRanAt: timestamp("last_ran_at", { withTimezone: true }),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("automation_rules_user_idx").on(t.userId),
    index("automation_rules_trigger_idx").on(t.triggerType),
    index("automation_rules_action_idx").on(t.actionType),
    index("automation_rules_updated_idx").on(t.updatedAt),
    index("automation_rules_sync_idx").on(t.syncVersion),
    index("automation_rules_deleted_idx").on(t.deletedAt),
    index("automation_rules_status_idx").on(t.status),
    index("automation_rules_source_idx").on(t.source),
  ],
);

export const insertAutomationRuleSchema = createInsertSchema(automationRulesTable);
export const selectAutomationRuleSchema = createSelectSchema(automationRulesTable);
export type AutomationRule = typeof automationRulesTable.$inferSelect;
export type InsertAutomationRule = typeof automationRulesTable.$inferInsert;
