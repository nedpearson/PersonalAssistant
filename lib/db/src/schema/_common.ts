import {
  integer,
  jsonb,
  pgEnum,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const SOURCES = [
  "web",
  "mobile",
  "siri",
  "ai",
  "google",
  "doordash",
  "system",
] as const;
export type Source = (typeof SOURCES)[number];

export const sourceEnum = pgEnum("source", SOURCES);

export const syncCols = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  syncVersion: integer("sync_version").notNull().default(0),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  deviceId: uuid("device_id"),
  source: sourceEnum("source").notNull().default("web"),
  status: varchar("status", { length: 32 }).notNull().default("active"),
  metadata: jsonb("metadata").$type<Record<string, unknown>>(),
};

export const softDeleteCol = {
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
};
