# Alarms, Timers, Reminders

LifeFlow AI maintains the **source of truth** for the user's alarms, timers, and reminders. The mobile app mirrors them into iOS so they ring even when the app is closed.

## Tables

`lib/db/src/schema/alarms.ts`:

- `alarms` — recurring or one-shot alarms with weekday mask, label, sound, snooze policy.
- `timers` — running timers with `expiresAt`, `label`, `lastStartedAt`.
- `reminder_deliveries` — append-only log of every reminder fire (used for de-dup + analytics).

Reminders themselves live in `lib/db/src/schema/tasks.ts` (the `reminders` table) since a reminder is a tiny task with a `remindAt` and no body.

## Services

| Service | File |
|---|---|
| `alarmService` | `artifacts/api-server/src/services/alarms/alarmService.ts` |
| `timerService` | `artifacts/api-server/src/services/alarms/timerService.ts` |
| `reminderDeliveryService` | `artifacts/api-server/src/services/alarms/reminderDeliveryService.ts` |
| `reminderService` (CRUD) | `artifacts/api-server/src/services/tasks/reminderService.ts` |

## Voice intents

| Intent | Slots |
|---|---|
| `set_alarm` | `time` (ISO or natural), `label?`, `repeat?` (weekday mask) |
| `set_timer` | `durationMinutes`, `label?` |
| `create_reminder` | `title`, `remindAt` |
| `complete_task` | `query` (fuzzy title match) |
| `delete_reminder` | `query` (always confirms) |

`create_reminder` requires both `title` and `remindAt` — Siri's slot extraction normalizes "remind me to call mom in 10 minutes" into both fields.

## Notification scheduling

On `alarmService.createAlarm` and `timerService.createTimer`, a row is scheduled in the unified notifications table (see [`docs/SYNC_ENGINE.md`](SYNC_ENGINE.md)):

| Service call | Notification category | When |
|---|---|---|
| `alarmService.createAlarm` | `alarm` | At trigger time |
| `timerService.createTimer` | `timer` | At expiry |
| `taskService.createTask` (with `remindAt`) | `task_reminder` | At `remindAt` |

The 60s delivery worker (`notificationDeliveryWorker`) atomically marks them sent and writes a `notification.deliver` event. Mobile picks them up via `GET /notifications` (currently a 30s poll on the Activity screen; APNs delivery is the next phase).

## iOS native delivery

Three Swift modules in the Siri extension handle on-device delivery so the user hears their alarm even when offline:

- `LifeFlowNotifications.swift` — `UNUserNotificationCenter` for reminders + soft alarms (iOS 25 and below).
- `LifeFlowEventKit.swift` — adds calendar-style events for `leave_for_event` so they appear in iOS Calendar.
- `LifeFlowAlarmKit.swift` — uses **AlarmKit on iOS 26+** for hard alarms (system-level UI, can't be silenced by Focus Mode), falls back to `UNNotificationRequest` on iOS 25 and below.

The mobile app subscribes to backend mutations via the activity feed and **mirrors** the canonical alarm/timer state into the OS at startup and on every change.

## Idempotent dedupe

Every notification dedupe key is `(userId, category, linkedObjectType, linkedObjectId)`. So:

- Re-creating the **same** alarm row replaces the notification's `scheduledFor` rather than scheduling a duplicate.
- Editing a task's `remindAt` updates the existing pending `task_reminder` notification.
- Already-delivered (`sentAt IS NOT NULL`) rows are not replaced — a new notification is scheduled. This avoids "the reminder I already heard 5 minutes ago just rang again."

## Snooze

The schema supports per-alarm snooze policy (`snoozeMinutes`, `maxSnoozes`). The API exposes `POST /alarms/:id/snooze` which both:

1. Re-schedules a fresh `alarm` notification at `now + snoozeMinutes`.
2. Increments the snooze counter and refuses past `maxSnoozes`.

The iOS AlarmKit module wires the system snooze button to the same endpoint.

## Cancellation

Deleting an alarm/timer/reminder calls `notificationSchedulerService.cancelByLink(userId, type, id)` which soft-deletes the pending notification row. iOS picks up the change on next sync and clears the local mirror.
