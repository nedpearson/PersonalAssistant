# Sync Engine

LifeFlow AI is multi-device by default. Every mutation made on web, mobile, Siri, the Google Home webhook, or the AI chat appears as an event other devices can see in near real time. This is **observability sync** — every domain table also carries a per-row sync envelope, but the cross-device "what just happened" feed is powered by `sync_events`.

## Components

| Layer | Where |
|---|---|
| Per-row envelope on every domain table | `lib/db/src/schema/_common.ts` (`syncVersion`, `lastModifiedSource`, `lastModifiedDeviceId`, `clientUpdatedAt`, `serverUpdatedAt`, `deletedAt`) |
| Append-only event log | `lib/db/src/schema/sync.ts` → `sync_events` |
| Service helpers | `artifacts/api-server/src/services/sync/syncEventService.ts` |
| Routes | `artifacts/api-server/src/routes/sync.ts` |
| Web UI | `artifacts/web/src/pages/activity.tsx` + `components/SyncStatusBadge.tsx` |
| Mobile UI | `artifacts/mobile/app/activity.tsx` |

## API

| Method | Path | Description |
|---|---|---|
| `GET` | `/sync/activity?since=&limit=` | Joined feed (sync_events + domain labels), newest first |
| `GET` | `/sync/status` | `{ serverTime, lastEventAt, totalEvents, perDomain, perSource }` |
| `GET` | `/sync/changes?since=&limit=` | Raw `sync_events` page, used by mobile pull-sync |

All routes are `requireAuth` and scoped by `req.userId`.

## `recordSyncEvent` / `recordSyncEventSilent`

Every mutator in the API calls one of these on success:

```ts
import { recordSyncEventSilent } from "../sync/syncEventService";

await recordSyncEventSilent({
  userId: req.userId,
  objectType: "task",
  objectId: task.id,
  operation: "create",
  payload: { title: task.title, dueAt: task.dueAt },
  source: req.headers["x-source"] ?? "web", // web | mobile | siri | google | doordash | system | ai
  deviceId: req.headers["x-device-id"] ?? null,
});
```

- `recordSyncEvent` rethrows; `recordSyncEventSilent` swallows errors so a failed sync write **never breaks the user-visible mutation**.
- The `source` enum is fixed: `web | mobile | siri | ai | google | doordash | system`. There is no `"user"`.
- Hooks wired today: `voiceAuditService.createVoiceCapture`, `taskService.createTask`, `calendarService.createLocalEvent`, `doordashRestaurantOrderService.createRestaurantOrderDraft`, `navigationService.navigate`. The notification delivery worker also records `notification.deliver` events.

## Per-domain sync status

`getSyncStatus` runs a `Promise.all` fan-out across the indexed last-modified columns of each domain. The web `SyncStatusBadge` renders this every 30s along with the unread notification count.

## Notifications integration

The notification system (12 categories: `task_reminder, calendar_reminder, alarm, timer, grocery_reminder, meal_prep, kid_reminder, doordash_draft, doordash_checkout, leave_for_event, navigation_reminder, daily_briefing`) is layered on top:

- `services/notifications/notificationSchedulerService` — `scheduleNotification` + `scheduleNotificationSilent`. **Idempotent dedupe** on `(userId, category, linkedObjectType, linkedObjectId)` — replaces if `scheduledFor` differs.
- `scheduledFor` lives in `metadata->>'scheduledFor'` (no dedicated column). Queries cast `(metadata->>'scheduledFor')::timestamptz`.
- `notificationDeliveryWorker` polls every 60s and uses `claimDueNow` — an atomic `UPDATE … FOR UPDATE SKIP LOCKED RETURNING` — so duplicate workers / overlapping ticks cannot double-deliver.
- An in-process `inFlight` re-entrancy guard handles the rare case where one tick takes longer than `TICK_MS`.
- Stale notifications older than `staleAfterMs = 2h` are silently dropped — long downtime won't burst-deliver yesterday's "leave now" reminders.
- On delivery, the worker writes a `notification.deliver` row to `sync_events`, so notification fires also surface in the activity feed.

## Hooks today

| Trigger | Notification(s) scheduled |
|---|---|
| `taskService.createTask` (with `remindAt`) | `task_reminder` at `remindAt` |
| `calendarService.createLocalEvent` (with `location && !allDay && leaveBy > now`) | `leave_for_event` at `startsAt - 20min` |
| `calendarService.createLocalEvent` (kid event) | `kid_reminder` |
| `calendarService.createLocalEvent` (other) | `calendar_reminder` |
| `alarmService.createAlarm` | `alarm` at trigger time |
| `timerService.createTimer` | `timer` at expiry |
| `doordashRestaurantOrderService.createRestaurantOrderDraft` | `doordash_draft` (immediate) **and** `doordash_checkout` (+30min) |

## Security notes

- `sync_events.payload` can include PII (task titles, transcripts, merchant names, addresses). Treat the table as sensitive — never expose it unscrubbed to clients other than the owning user.
- Every list query enforces `eq(sync_events.userId, req.userId)`. Cross-user reads are not possible through the public routes.
- The notification delivery worker is a system process and runs unauthenticated, but the `userId` of the row is preserved end-to-end so cross-user leakage cannot occur.

## Open work

- TTL / partitioning on `sync_events` — currently 10 indexes and write-heavy. A 30-day retention policy is recommended once data volume warrants it.
- APNs / FCM transport for `notifications` — today the mobile app polls; the worker only writes the DB row + sync event.
