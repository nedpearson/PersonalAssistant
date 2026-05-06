import {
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
import { syncCols } from "./_common";
import { usersTable } from "./users";

export const syncEventsTable = pgTable(
  "sync_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    objectType: varchar("object_type", { length: 64 }).notNull(),
    objectId: uuid("object_id").notNull(),
    operation: varchar("operation", { length: 16 }).notNull(),
    fromSyncVersion: integer("from_sync_version"),
    toSyncVersion: integer("to_sync_version").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>(),
    appliedAt: timestamp("applied_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    ...syncCols,
  },
  (t) => [
    index("sync_events_user_idx").on(t.userId),
    index("sync_events_device_idx").on(t.deviceId),
    index("sync_events_object_idx").on(t.objectType, t.objectId),
    index("sync_events_operation_idx").on(t.operation),
    index("sync_events_to_version_idx").on(t.toSyncVersion),
    index("sync_events_applied_idx").on(t.appliedAt),
    index("sync_events_updated_idx").on(t.updatedAt),
    index("sync_events_sync_idx").on(t.syncVersion),
    index("sync_events_status_idx").on(t.status),
    index("sync_events_source_idx").on(t.source),
  ],
);

export const syncConflictsTable = pgTable(
  "sync_conflicts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => usersTable.id, { onDelete: "cascade" }),
    objectType: varchar("object_type", { length: 64 }).notNull(),
    objectId: uuid("object_id").notNull(),
    serverSyncVersion: integer("server_sync_version").notNull(),
    clientSyncVersion: integer("client_sync_version").notNull(),
    serverPayload: jsonb("server_payload").$type<Record<string, unknown>>(),
    clientPayload: jsonb("client_payload").$type<Record<string, unknown>>(),
    resolution: varchar("resolution", { length: 32 }).notNull().default("server_wins"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    notes: text("notes"),
    ...syncCols,
  },
  (t) => [
    index("sync_conflicts_user_idx").on(t.userId),
    index("sync_conflicts_device_idx").on(t.deviceId),
    index("sync_conflicts_object_idx").on(t.objectType, t.objectId),
    index("sync_conflicts_resolution_idx").on(t.resolution),
    index("sync_conflicts_updated_idx").on(t.updatedAt),
    index("sync_conflicts_sync_idx").on(t.syncVersion),
    index("sync_conflicts_status_idx").on(t.status),
    index("sync_conflicts_source_idx").on(t.source),
  ],
);

export const insertSyncEventSchema = createInsertSchema(syncEventsTable);
export const selectSyncEventSchema = createSelectSchema(syncEventsTable);
export type SyncEvent = typeof syncEventsTable.$inferSelect;
export type InsertSyncEvent = typeof syncEventsTable.$inferInsert;

export const insertSyncConflictSchema = createInsertSchema(syncConflictsTable);
export const selectSyncConflictSchema = createSelectSchema(syncConflictsTable);
export type SyncConflict = typeof syncConflictsTable.$inferSelect;
export type InsertSyncConflict = typeof syncConflictsTable.$inferInsert;
