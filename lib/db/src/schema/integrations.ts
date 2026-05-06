import {
  index,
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
