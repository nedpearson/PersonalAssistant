import {
  index,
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

export const connectedAccountsTable = pgTable(
  "connected_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    provider: varchar("provider", { length: 32 }).notNull(),
    providerAccountId: varchar("provider_account_id", { length: 255 }).notNull(),
    accountEmail: varchar("account_email", { length: 320 }),
    scopes: text("scopes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    uniqueIndex("connected_accounts_provider_account_unique").on(
      t.provider,
      t.providerAccountId,
    ),
    index("connected_accounts_user_idx").on(t.userId),
    index("connected_accounts_provider_idx").on(t.provider),
    index("connected_accounts_updated_idx").on(t.updatedAt),
    index("connected_accounts_sync_idx").on(t.syncVersion),
    index("connected_accounts_deleted_idx").on(t.deletedAt),
    index("connected_accounts_status_idx").on(t.status),
    index("connected_accounts_source_idx").on(t.source),
  ],
);

export const oauthTokensTable = pgTable(
  "oauth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    connectedAccountId: uuid("connected_account_id")
      .notNull()
      .references(() => connectedAccountsTable.id, { onDelete: "cascade" }),
    accessTokenEncrypted: text("access_token_encrypted").notNull(),
    refreshTokenEncrypted: text("refresh_token_encrypted"),
    tokenType: varchar("token_type", { length: 32 }).notNull().default("Bearer"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    scopes: text("scopes"),
    ...syncCols,
    ...softDeleteCol,
  },
  (t) => [
    index("oauth_tokens_user_idx").on(t.userId),
    index("oauth_tokens_account_idx").on(t.connectedAccountId),
    index("oauth_tokens_updated_idx").on(t.updatedAt),
    index("oauth_tokens_sync_idx").on(t.syncVersion),
    index("oauth_tokens_deleted_idx").on(t.deletedAt),
    index("oauth_tokens_status_idx").on(t.status),
    index("oauth_tokens_source_idx").on(t.source),
    index("oauth_tokens_expires_idx").on(t.expiresAt),
  ],
);

export const insertConnectedAccountSchema = createInsertSchema(connectedAccountsTable);
export const selectConnectedAccountSchema = createSelectSchema(connectedAccountsTable);
export type ConnectedAccount = typeof connectedAccountsTable.$inferSelect;
export type InsertConnectedAccount = typeof connectedAccountsTable.$inferInsert;

export const insertOAuthTokenSchema = createInsertSchema(oauthTokensTable);
export const selectOAuthTokenSchema = createSelectSchema(oauthTokensTable);
export type OAuthToken = typeof oauthTokensTable.$inferSelect;
export type InsertOAuthToken = typeof oauthTokensTable.$inferInsert;
