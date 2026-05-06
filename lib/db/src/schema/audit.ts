import {
  index,
  jsonb,
  pgTable,
  text,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { syncCols } from "./_common";
import { usersTable } from "./users";

export const auditLogsTable = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => usersTable.id, { onDelete: "set null" }),
    actorType: varchar("actor_type", { length: 32 }).notNull().default("user"),
    action: varchar("action", { length: 64 }).notNull(),
    objectType: varchar("object_type", { length: 64 }),
    objectId: uuid("object_id"),
    ip: varchar("ip", { length: 64 }),
    userAgent: text("user_agent"),
    diff: jsonb("diff").$type<Record<string, unknown>>(),
    ...syncCols,
  },
  (t) => [
    index("audit_logs_user_idx").on(t.userId),
    index("audit_logs_action_idx").on(t.action),
    index("audit_logs_object_idx").on(t.objectType, t.objectId),
    index("audit_logs_updated_idx").on(t.updatedAt),
    index("audit_logs_sync_idx").on(t.syncVersion),
    index("audit_logs_status_idx").on(t.status),
    index("audit_logs_source_idx").on(t.source),
  ],
);

export const insertAuditLogSchema = createInsertSchema(auditLogsTable);
export const selectAuditLogSchema = createSelectSchema(auditLogsTable);
export type AuditLog = typeof auditLogsTable.$inferSelect;
export type InsertAuditLog = typeof auditLogsTable.$inferInsert;
