# LifeFlow iOS Siri / App Intents

Real native iOS support for Siri via App Intents — no Siri Shortcut JSON, no fakes. Siri becomes the global master command entry point and routes through `/api/commands/execute`.

## What ships

- **Universal intent** — `AddToLifeFlowIntent` ("Add to LifeFlow [anything]")
- **Domain intents** — Add Grocery / Task / Reminder / Calendar Event / Family Event / Note
- **DoorDash** — Order, Reorder, Open Draft (deep-link only — never auto-checkout)
- **Waze** — Navigate, Next Event, Family Pickup
- **Today** — `AskTodayIntent` ("What's my day look like")
- **Alarm / Timer** — `SetLifeFlowAlarmIntent`, `SetLifeFlowTimerIntent` — backend persists `alarms` / `timers` rows; iOS schedules via AlarmKit (iOS 26+) or `UNUserNotificationCenter` fallback so they fire even when the app is closed.
- **Reminder variants** — "remind me to leave 20 min early for soccer practice" → `reminder_leave_early` finds the next event with a location and back-dates the reminder. "remind me when DoorDash is ready" → `reminder_doordash_ready` schedules a reminder at now+ETA. Both can mirror into Apple Reminders via EventKit.
- **Open section** — `OpenLifeFlowSectionIntent`

All 17 intents call `POST /api/commands/execute` with `{ text, deviceId, intentHint, source: "siri" }` using the auth token the app stores in App Group `group.lifeflowai.shared`. Each command:

1. Creates a `VoiceCapture` row
2. Routes through the AI command router
3. Auto-executes safe actions (groceries / tasks / reminders / notes / Waze / app section / today)
4. Stages risky actions as drafts (DoorDash) — confirmation happens in DoorDash
5. Writes an `AuditLog`
6. Returns `spokenReply` + `deepLink` so Siri replies & deep-links into the right screen

## Files added

```text
artifacts/mobile/
  app.json                                    # scheme: ["lifeflow", "mobile"], plugin, NSSiriUsageDescription
  plugins/
    withLifeFlowSiri.js                       # Expo config plugin
    ios/
      LifeFlowSharedConfig.swift              # App Group UserDefaults bridge
      LifeFlowAPI.swift                       # POST /api/commands/execute
      LifeFlowNotifications.swift             # UNUserNotificationCenter scheduling
      LifeFlowEventKit.swift                  # Apple Reminders (EKEventStore)
      LifeFlowAlarmKit.swift                  # AlarmKit (iOS 26+) → notification fallback
      LifeFlowAppIntents.swift                # 17 App Intents
      LifeFlowAppShortcuts.swift              # AppShortcutsProvider phrases
      LifeFlowBridge.swift                    # RN ↔ shared UserDefaults + scheduling + Apple Reminders
      LifeFlowBridge.m                        # Obj-C bridge header
  utils/
    siriBridge.ts                             # JS wrapper (no-op on Android/web)
    deepLinkRouter.ts                         # lifeflow:// → expo-router push
  context/AuthContext.tsx                     # writes token+apiBase to App Group on login/refresh
  app/_layout.tsx                             # Linking listener → deepLinkRouter
artifacts/api-server/src/
  routes/commands.ts                          # POST /api/commands/execute
  services/voice/wazeService.ts               # waze://?q=… link builder + next-event lookup
  services/voice/{siri,action}*.ts            # +waze_navigate, waze_next_event, waze_family_pickup, ask_today
docs/IOS_SIRI.md                              # this file
```

## Build steps (one-time, on a Mac)

> Native code can't compile on Replit. These steps run on your local Mac with Xcode 15+, macOS 14+, and an Apple Developer account.

```sh
# 1. Install deps
pnpm install

# 2. Generate the iOS project from app.json
pnpm --filter @workspace/mobile exec expo prebuild --platform ios --clean

# 3. Open in Xcode
open artifacts/mobile/ios/Mobile.xcworkspace
```

In Xcode, on the app target → **Signing & Capabilities**:

1. **Siri** capability — click **+ Capability**, add **Siri**.
2. **App Groups** — click **+ Capability**, add **App Groups**, then **+** the group `group.lifeflowai.shared`. The plugin already wrote it to the entitlements file; you may need to refresh.
3. Make sure **Automatically manage signing** is on, with your team selected.
4. Build & run to a real iPhone (App Intents misbehave on some Simulator builds; physical device is recommended).

After install:

- The 17 App Shortcuts appear in **Settings → Apple Intelligence & Siri → My Shortcuts** without any setup.
- Sign in to LifeFlow once on the device — the JS layer pushes your auth token + API base into the shared App Group so Siri can call the API.

## URL scheme & deep links

`lifeflow://` is registered in Info.plist by the plugin. Routing handled by `utils/deepLinkRouter.ts`:

| URL                              | Destination          |
| -------------------------------- | -------------------- |
| `lifeflow://today`               | Today / Dashboard    |
| `lifeflow://grocery/:id`         | Groceries tab        |
| `lifeflow://task/:id`            | Tasks                |
| `lifeflow://calendar/:id`        | Calendar             |
| `lifeflow://family/:id`          | Family               |
| `lifeflow://note/:id`            | Notes                |
| `lifeflow://doordash/draft/:id`  | DoorDash             |
| `lifeflow://command/:id`         | Voice tab (capture)  |
| `lifeflow://<section>`           | Matching tab/screen  |

External URLs returned by intents (Waze `https://waze.com/ul?...`, DoorDash `https://www.doordash.com/...`) are forwarded to the OS via `Linking.openURL`.

## Try it

After building to a device and signing in:

- "Hey Siri, we need carrots" → grocery item created, "Added carrots to groceries."
- "Hey Siri, add soccer practice tomorrow at 5 to LifeFlow" → calendar event staged, deep-links to Calendar.
- "Hey Siri, remind me to pay insurance Friday with LifeFlow" → reminder created.
- "Hey Siri, order Raising Cane's 3 Finger Combo with 2 toasts on LifeFlow" → DoorDash draft + deep link, "I built your DoorDash order draft. Please confirm checkout."
- "Hey Siri, navigate to Jack's practice in LifeFlow" → looks up next calendar event matching "Jack" with a location, opens Waze.
- "Hey Siri, open Waze to my next event in LifeFlow" → opens Waze to next event with a location.
- "Hey Siri, what's my day look like in LifeFlow" → opens the Today screen.
- "Hey Siri, add to LifeFlow buy more dog food" → universal entry, classifier picks the right intent.

## Safety rules enforced server-side

These guardrails live in `artifacts/api-server/src/services/voice/actionExecutionService.ts` and are not bypassable from the client:

- **DoorDash** — only ever creates a `doordash_order_drafts` row + deep link; no checkout call path exists.
- **Email send** — no `email_send` intent in the router.
- **Deletes** — no delete intents. Risky / unwired intents (alarms, timers) return `needs_confirmation` with no side effect.
- **Deep links** — DoorDash links are sanitized to `https://www.doordash.com` only; Waze links to `https://waze.com` only; everything else is rejected before being returned to the client.
- **Audit** — every command writes a `voice_captures` row + `audit_logs` entry, even on upstream failure (OpenAI outage included).

## Phase 8 — Alarms / Timers / Reminder deliveries

New backend tables (`lib/db/src/schema/alarms.ts`):

- `alarms` — label, triggerAt, repeat (jsonb), enabled, sound, snoozeMinutes, nativeId, nativeKind
- `timers` — label, durationSeconds, startedAt, expiresAt, status, nativeId, nativeKind
- `reminder_deliveries` — FK→reminders, channel (`local_notification` | `push` | `apple_reminder` | `email` | `sms`), providerId, scheduledFor, deliveredAt, status, payload
- `apple_reminder_mappings` — FK→reminders, appleItemId (EKReminder.calendarItemIdentifier), listName, appleSyncedAt

New backend routes (`/api/alarms.ts`, all `requireAuth`):

| Method | Path | Purpose |
| --- | --- | --- |
| GET / POST | `/api/alarms` | list / create alarm |
| GET / PATCH / DELETE | `/api/alarms/:id` | read / toggle enabled / set native binding / soft-delete |
| GET / POST | `/api/timers` | list / create timer |
| GET / PATCH / DELETE | `/api/timers/:id` | read / set native binding / cancel |
| POST / GET | `/api/reminders/:id/deliveries` | record + list scheduled deliveries |
| POST | `/api/reminders/:id/apple-mapping` | upsert Apple Reminders mapping |

Voice flow: `SetLifeFlowAlarmIntent` / `SetLifeFlowTimerIntent` send the dictated phrase to `/api/commands/execute`. The classifier (`siriCommandService.ts`) parses time/duration; the executor (`actionExecutionService.ts`) calls `alarmService.createAlarm` / `timerService.createTimer` and returns `lifeflow://alarm/:id` or `lifeflow://timer/:id`. The Swift intent then calls `LifeFlowAlarmKit.scheduleAlarm` / `scheduleTimer` to schedule on iOS, and PATCHes the new row with `{nativeId, nativeKind}` so the row knows which native surface owns the firing.

JS-side scheduling (e.g. when the user creates an alarm in the app, not via Siri) uses `utils/siriBridge.ts`:

```ts
import { scheduleLocalAlarm, addAppleReminder, requestNotificationsPermission } from "@/utils/siriBridge";

await requestNotificationsPermission();
const binding = await scheduleLocalAlarm({ triggerAtIso, label: "Wake up", snoozeMinutes: 9 });
// → { nativeId, nativeKind: "alarmkit" | "notification" } | null on Android/web
```

### iOS 26 AlarmKit notes

`LifeFlowAlarmKit.swift` is guarded with `#if canImport(AlarmKit)` + `#available(iOS 26.0, *)`. On iOS < 26 (or when the AlarmKit entitlement is missing) it transparently falls back to a `UNUserNotificationCenter` notification — same return shape, different `nativeKind`. To enable AlarmKit on a Mac build:

1. Build with the iOS 26 SDK.
2. Add the `com.apple.developer.alarmkit` entitlement in Xcode → Signing & Capabilities.
3. The plugin already adds `NSAlarmKitUsageDescription` to `Info.plist`.
4. Replace the `nil`-returning AlarmKit helpers in `LifeFlowAlarmKit.swift` with the real `AlarmManager` calls (kept stubbed so the project compiles against any SDK).

### Apple Reminders (EventKit)

`LifeFlowEventKit.swift` requests reminders access (full access on iOS 17+) and writes via `EKEventStore.save`. Plugin adds both `NSRemindersUsageDescription` and `NSRemindersFullAccessUsageDescription` to `Info.plist`. After saving, JS POSTs the resulting `appleItemId` to `/api/reminders/:id/apple-mapping` so the LifeFlow reminder knows its Apple twin.
