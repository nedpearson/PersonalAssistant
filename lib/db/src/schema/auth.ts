import {
  index,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { syncCols } from "./_common";
import { usersTable } from "./users";

export const authSessionsTable = pgTable(
  "auth_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    refreshTokenHash: text("refresh_token_hash").notNull(),
    deviceFingerprint: varchar("device_fingerprint", { length: 255 }),
    userAgent: text("user_agent"),
    ip: varchar("ip", { length: 64 }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    ...syncCols,
  },
  (t) => [
    index("auth_sessions_user_idx").on(t.userId),
    index("auth_sessions_expires_idx").on(t.expiresAt),
    index("auth_sessions_revoked_idx").on(t.revokedAt),
    index("auth_sessions_updated_idx").on(t.updatedAt),
    index("auth_sessions_sync_idx").on(t.syncVersion),
    index("auth_sessions_status_idx").on(t.status),
    index("auth_sessions_source_idx").on(t.source),
  ],
);

export const insertAuthSessionSchema = createInsertSchema(authSessionsTable);
export const selectAuthSessionSchema = createSelectSchema(authSessionsTable);
export type AuthSession = typeof authSessionsTable.$inferSelect;
export type InsertAuthSession = typeof authSessionsTable.$inferInsert;
