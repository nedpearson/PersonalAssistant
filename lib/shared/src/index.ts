import { z } from "zod";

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
export const sourceSchema = z.enum(SOURCES);

export const ENTITY_STATUSES = [
  "active",
  "archived",
  "completed",
  "snoozed",
  "cancelled",
  "draft",
  "pending",
] as const;
export type EntityStatus = (typeof ENTITY_STATUSES)[number];
export const entityStatusSchema = z.enum(ENTITY_STATUSES);

export const SYNC_OPERATIONS = ["create", "update", "delete"] as const;
export type SyncOperation = (typeof SYNC_OPERATIONS)[number];
export const syncOperationSchema = z.enum(SYNC_OPERATIONS);

export const CONFLICT_RESOLUTIONS = [
  "server_wins",
  "client_wins",
  "manual",
  "merged",
] as const;
export type ConflictResolution = (typeof CONFLICT_RESOLUTIONS)[number];
export const conflictResolutionSchema = z.enum(CONFLICT_RESOLUTIONS);

/**
 * Sync envelope columns present on every synced entity.
 * Server is authoritative for syncVersion, lastSyncedAt, createdAt, updatedAt.
 */
export const syncEnvelopeSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deletedAt: z.string().datetime().nullable().optional(),
  syncVersion: z.number().int().nonnegative(),
  lastSyncedAt: z.string().datetime().nullable().optional(),
  deviceId: z.string().uuid().nullable().optional(),
  source: sourceSchema,
  status: z.string().min(1).max(32),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type SyncEnvelope = z.infer<typeof syncEnvelopeSchema>;

/**
 * Fields a client may set on a create. Server fills the rest of the envelope.
 */
export const clientCreateMetaSchema = z.object({
  deviceId: z.string().uuid().optional(),
  source: sourceSchema.optional(),
  status: z.string().min(1).max(32).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type ClientCreateMeta = z.infer<typeof clientCreateMetaSchema>;

/**
 * Fields a client may set on an update. clientSyncVersion is required so the
 * server can detect conflicts (client_sync_version < server_sync_version → conflict).
 */
export const clientUpdateMetaSchema = clientCreateMetaSchema.extend({
  clientSyncVersion: z.number().int().nonnegative(),
});
export type ClientUpdateMeta = z.infer<typeof clientUpdateMetaSchema>;

/**
 * One queued mutation from a mobile client's offline queue.
 */
export const syncQueueItemSchema = z.object({
  clientOpId: z.string().min(1),
  objectType: z.string().min(1).max(64),
  objectId: z.string().uuid(),
  operation: syncOperationSchema,
  payload: z.record(z.string(), z.unknown()),
  clientSyncVersion: z.number().int().nonnegative(),
  occurredAt: z.string().datetime(),
  deviceId: z.string().uuid().optional(),
  source: sourceSchema.default("mobile"),
  destructive: z.boolean().default(false),
  confirmedDestructive: z.boolean().default(false),
});
export type SyncQueueItem = z.infer<typeof syncQueueItemSchema>;

export const syncPushRequestSchema = z.object({
  deviceId: z.string().uuid(),
  items: z.array(syncQueueItemSchema).max(500),
});
export type SyncPushRequest = z.infer<typeof syncPushRequestSchema>;

export const syncPushItemResultSchema = z.object({
  clientOpId: z.string(),
  status: z.enum(["applied", "conflict", "rejected", "skipped"]),
  serverSyncVersion: z.number().int().nonnegative().optional(),
  conflictId: z.string().uuid().optional(),
  reason: z.string().optional(),
});
export type SyncPushItemResult = z.infer<typeof syncPushItemResultSchema>;

export const syncPushResponseSchema = z.object({
  results: z.array(syncPushItemResultSchema),
});
export type SyncPushResponse = z.infer<typeof syncPushResponseSchema>;

export const syncPullRequestSchema = z.object({
  deviceId: z.string().uuid(),
  sinceSyncVersion: z.number().int().nonnegative().default(0),
  objectTypes: z.array(z.string()).optional(),
  limit: z.number().int().min(1).max(1000).default(200),
});
export type SyncPullRequest = z.infer<typeof syncPullRequestSchema>;

export const syncPullChangeSchema = z.object({
  objectType: z.string(),
  objectId: z.string().uuid(),
  operation: syncOperationSchema,
  toSyncVersion: z.number().int().nonnegative(),
  payload: z.record(z.string(), z.unknown()).nullable(),
  appliedAt: z.string().datetime(),
});
export type SyncPullChange = z.infer<typeof syncPullChangeSchema>;

export const syncPullResponseSchema = z.object({
  changes: z.array(syncPullChangeSchema),
  highWaterSyncVersion: z.number().int().nonnegative(),
  hasMore: z.boolean(),
});
export type SyncPullResponse = z.infer<typeof syncPullResponseSchema>;

export const SYNCED_OBJECT_TYPES = [
  "user",
  "device",
  "connected_account",
  "oauth_token",
  "calendar",
  "calendar_event",
  "calendar_attendee",
  "shared_calendar",
  "task",
  "reminder",
  "voice_capture",
  "voice_correction",
  "note",
  "grocery_category",
  "grocery_item",
  "grocery_template",
  "grocery_template_item",
  "recipe",
  "recipe_ingredient",
  "meal_plan",
  "meal_plan_entry",
  "meal_preference",
  "pantry_item",
  "fridge_scan",
  "fridge_detected_item",
  "family_member",
  "kid_profile",
  "email_thread",
  "email_summary",
  "email_action",
  "doordash_connection",
  "doordash_preference",
  "doordash_store_preference",
  "doordash_order_draft",
  "doordash_order_draft_item",
  "doordash_item_match",
  "doordash_handoff_log",
  "automation_rule",
  "notification",
  "user_preference",
  "integration_health",
  "search_index",
] as const;
export type SyncedObjectType = (typeof SYNCED_OBJECT_TYPES)[number];
export const syncedObjectTypeSchema = z.enum(SYNCED_OBJECT_TYPES);
