# LifeFlow AI — Sync Design

## Principles

1. **Server is the source of truth.** Authoritative state lives in PostgreSQL. Clients hold cached / queued copies.
2. **Web is online-first.** The web client reads live server state via TanStack Query — no offline queue, no local DB.
3. **Mobile is offline-first.** The Expo app maintains a local outbox of pending mutations and a local cache of pulled state. It pushes when online and pulls deltas on demand.
4. **Latest valid update wins.** Default conflict policy: the most recent server-applied write wins. The losing payload is preserved in `sync_conflicts` so it can be reviewed or manually merged.
5. **Destructive actions require explicit confirmation.** Deletes and bulk overwrites must carry `confirmedDestructive: true` in the queued op. Without it, the server records a conflict instead of applying.
6. **Every synced row has a sync envelope.** `id`, `userId`, `createdAt`, `updatedAt`, `deletedAt` (where applicable), `syncVersion`, `lastSyncedAt`, `deviceId`, `source`, `status`, `metadata`.

## Data shapes

The Drizzle schemas in `lib/db/src/schema/` define the storage. The shared envelope and wire formats live in `@workspace/shared` (`lib/shared/src/index.ts`):

- `syncEnvelopeSchema` — the columns every synced row carries.
- `syncQueueItemSchema` — one queued mutation from a client.
- `syncPushRequestSchema` / `syncPushResponseSchema` — bulk client → server.
- `syncPullRequestSchema` / `syncPullResponseSchema` — server → client deltas.
- `syncedObjectTypeSchema` — the closed set of replicable object types.

## Versioning

- Each row stores a monotonically increasing `syncVersion` (per row). The server bumps it on every successful write.
- Each `sync_events` row records the `(fromSyncVersion, toSyncVersion)` transition for replay and audit.
- Pull is keyed by `sinceSyncVersion`: the server returns events with `toSyncVersion > sinceSyncVersion`, ordered ascending, capped by `limit`. The response includes `highWaterSyncVersion` so the client can resume.

## Conflict handling

When a client pushes an update with `clientSyncVersion < currentServerSyncVersion`:

1. The server logs a row in `sync_conflicts` with both payloads, the two versions, and `resolution = "server_wins"` (default).
2. The server returns `{ status: "conflict", conflictId, serverSyncVersion }` for that op so the client can refetch the authoritative row.
3. If the operation is destructive (`operation = "delete"` or a bulk-overwrite custom op) and `confirmedDestructive !== true`, the server treats it as a conflict regardless of versions — the user must reconfirm in the UI.
4. The client may later resubmit a merged payload; that new write goes through the normal flow and bumps `syncVersion` again.

Other resolutions (`client_wins`, `manual`, `merged`) are stored on `sync_conflicts.resolution` when an admin / future merge UI overrides the default.

## Push flow (mobile)

1. Mobile records each user mutation in a local queue (`@workspace/shared`'s `SyncQueueItem` shape).
2. When online, it `POST /api/sync/push` with the batch (≤ 500 items per call).
3. Server validates each item, applies in order per `(userId, objectType, objectId)`, returns per-item results.
4. Applied items are removed from the local queue. Conflicts are surfaced in the UI for review.

## Pull flow (mobile + web background)

1. Client `POST /api/sync/pull` with `sinceSyncVersion` for each object type it cares about.
2. Server returns the next page of `sync_events` (capped by `limit`), plus `highWaterSyncVersion` and `hasMore`.
3. Client applies events to its local cache and persists `highWaterSyncVersion` for the next pull.

## Source attribution

The `source` enum (`web | mobile | siri | ai | google | doordash | system`) is required on every write so we can audit where any change came from. Background jobs use `system`; AI-driven writes (e.g. an automation rule mutating a task) use `ai`; OAuth-pulled rows from Google or DoorDash use those source values.

## Audit & integrity

- `audit_logs` records security-relevant actions (auth, integration linking, destructive ops). It is not part of the sync stream — clients never push to it.
- `integration_health` records the last known state of each external provider per user.
- `search_index` is a server-managed projection; clients read it but do not push to it.

## Implementation status

This document defines the contract. The Drizzle schema, the `@workspace/shared` envelope/wire types, and the existing OpenAPI scaffolding are in place. The `/api/sync/push` and `/api/sync/pull` route handlers are intentionally not implemented yet — they will be added when the first synced feature lands, so we don't ship dead endpoints.
