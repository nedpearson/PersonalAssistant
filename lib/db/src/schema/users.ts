import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createInsertSchema, createSelectSchema } from "drizzle-zod";
import { softDeleteCol, syncCols } from "./_common";

export const usersTable = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: varchar("email", { length: 320 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    displayName: text("display_name"),
    avatarUrl: text("avatar_url"),
    timezone: varchar("timezone", { length: 64 }).notNull().default("UTC"),
    locale: varchar("locale", { length: 16 }).notNull().default("en-US"),
    passwordHash: text("password_hash"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    uniqueIndex("users_email_unique").on(sql`lower(${t.email})`),
    index("users_updated_idx").on(t.updatedAt),
    index("users_sync_idx").on(t.syncVersion),
    index("users_deleted_idx").on(t.deletedAt),
    index("users_status_idx").on(t.status),
    index("users_source_idx").on(t.source),
  ],
);

export const insertUserSchema = createInsertSchema(usersTable);
export const selectUserSchema = createSelectSchema(usersTable);
export type User = typeof usersTable.$inferSelect;
export type InsertUser = typeof usersTable.$inferInsert;
