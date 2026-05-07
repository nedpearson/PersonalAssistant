# Google Calendar + Gmail

Both Calendar and Gmail are wired through Replit Connectors (see [`docs/GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md)). LifeFlow AI keeps a local mirror of recent data so the UI can render offline-friendly views and the AI agents can reason without round-tripping Google on every request.

## Calendar

### Tables

`lib/db/src/schema/calendar.ts`:

- `calendars` — one row per Google calendar the user has linked. `kind` is `personal | family | shared`.
- `calendar_events` — events. `familyMemberId` is **intentionally not** a hard FK (avoids circular schema imports between `calendar` and `family`); enforce in app code.

### Routes

| Method | Path | Description |
|---|---|---|
| `POST` | `/calendar/sync` | Pull all calendars + 60-day window of events |
| `GET` | `/calendar/events?from=&to=` | Range query |
| `POST` | `/calendar/events` | Create (writes locally + pushes to Google) |
| `PATCH` | `/calendar/events/:id` | Update |
| `DELETE` | `/calendar/events/:id` | Cancel (soft-delete + status=`cancelled` + sync bump) |
| `POST` | `/calendar/calendars` | Add a new local calendar |
| `POST` | `/calendar/events/:id/attendees` | Add attendees |
| `GET` | `/calendar/inbox` | Pending invites |

### Services

`artifacts/api-server/src/services/calendar/`:

- `calendarService` — local CRUD, the source of truth.
- `calendarSyncService.pushEventToGoogle` — write-through to Google Calendar.
- `calendarAgent` — Siri/voice → calendar (handles "schedule a meeting tomorrow at 3").
- `eventNavigationService` — produces Waze + Google Maps deep links for any event with a `location`.
- `attendeeResolverService` — resolves "with mom" → email lookup.

### Voice intents

`calendar_create_event`, `reschedule_event`, `delete_event` — all in [`docs/SIRI_APP_INTENTS.md`](SIRI_APP_INTENTS.md). `reschedule_event` and `delete_event` confirm on the second turn when the event has attendees (the calendar invite re-send is irreversible).

### Notification hooks

When `calendarService.createLocalEvent` runs:

- If `location && !allDay && leaveBy > now`, schedule `leave_for_event` at `startsAt - 20min` (naive — no real drive-time estimate yet).
- Schedule `kid_reminder` if the event's `familyMemberId` resolves to a kid profile, otherwise `calendar_reminder`.

### Web UI

- Month grid + day agenda at `/calendar`.
- Dashboard "Today's agenda" reads from the same store.

### Mobile UI

- Week strip + day agenda.
- "Leave soon" tile if a `leave_for_event` is within 30 minutes.

## Gmail

### Tables

`lib/db/src/schema/email.ts` — threads, messages, labels.

### Routes

| Method | Path | Description |
|---|---|---|
| `POST` | `/email/sync` | Pull recent threads |
| `GET` | `/email/threads` | List with filters (label, unread) |
| `GET` | `/email/threads/:id/messages` | Thread detail |
| `POST` | `/email/send` | Send a new message |
| `DELETE` | `/email/messages/:id` | **Trash** (not permanent delete — `gmail.modify` scope cannot hard-delete) |

### Services

`artifacts/api-server/src/services/email/` — `emailSyncService`, `emailService`.

### UI

- Web: split-pane inbox at `/email`.
- Mobile: under **More**.

### Important-email heuristic

Used by the daily briefing (`buildDailyBriefing`): a message is "important" if `unread === true` and `receivedAt >= now - 24h`. This is intentionally simple and conservative; we'll layer LLM importance ranking once the user opts in.

## Type gotcha

`EmailThreadItem` only has `id`, `providerThreadId`, `subject?`, `snippet?`, `lastMessageAt?`, `category?`. There is **no** `from` or `read` field on the list type — fetch the message detail for those.

## Disconnecting

To unlink Google entirely, the user goes to Settings → Integrations → Disconnect. This removes the per-user connector grant. Local mirrored data (calendars, events, threads) is **not** deleted — it remains read-only until the user explicitly purges it from Settings → Memory (see Phase 18 personalization page).
