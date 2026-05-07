# Siri App Intents (iOS)

Siri is the global master command interface for LifeFlow AI. The user can speak to Siri without opening the app and have the request routed through the same `/voice/command` engine that powers the in-app AI chat.

## Architecture

```
User speaks to Siri
   │
   ▼
iOS App Intents extension (Swift)        ← provided by withLifeFlowSiri.js plugin
   │  (token shared via App Group)
   ▼
POST {API_URL}/api/commands/execute
   { text, deviceId, intentHint, source: "siri" }
   │
   ▼
voiceCommandRouter (artifacts/api-server)
   ├─ classify with gpt-5.4 (json_object)
   ├─ route to a domain service
   ├─ persist VoiceCapture + audit row
   └─ recordSyncEventSilent({source: "siri"})
   │
   ▼
{ intent, status, spokenReply, deepLink?, objectType?, objectId? }
```

The full build-side notes live in [`docs/IOS_SIRI.md`](IOS_SIRI.md). This doc covers the runtime contract.

## The plugin

`artifacts/mobile/plugins/withLifeFlowSiri.js` is an Expo config plugin that, during `expo prebuild`:

- Adds an **App Intents extension target** to the iOS project.
- Adds an **App Group** (`group.app.lifeflow.shared`) so the JS app and the Swift extension can share the bearer token via Keychain.
- Adds the Siri capability and the required `NSSiriUsageDescription`.
- Drops in `LifeFlowAppIntents.swift` (and its 17+ intent definitions) and the supporting `LifeFlowNotifications.swift`, `LifeFlowEventKit.swift`, `LifeFlowAlarmKit.swift`.

## Intent inventory

The 17+ App Intents map to backend voice intents:

| Siri intent | Routes to |
|---|---|
| Start order with LifeFlow | `doordash_restaurant_order` / `doordash_grocery_order` |
| Reorder with LifeFlow | `doordash_reorder` |
| Cancel my LifeFlow order | `cancel_doordash_draft` |
| Add to my LifeFlow groceries | `add_to_grocery_list` |
| Mark grocery as bought in LifeFlow | `mark_grocery_purchased` |
| Suggest a meal in LifeFlow | `suggest_meal` |
| Cook with what I have | `cook_with_what_i_have` |
| Order something similar | `order_similar_meal` |
| What's on my LifeFlow today | `daily_briefing` |
| Read my kids' schedule | `kids_briefing` |
| Read my orders | `order_briefing` |
| Navigate with LifeFlow | `navigate_to` / `navigate_to_alias` / `navigate_next_event` / `navigate_family_pickup` / `navigate_doordash_pickup` |
| Set a LifeFlow alarm | `set_alarm` |
| Set a LifeFlow timer | `set_timer` |
| Add a LifeFlow task | `create_task` |
| Add a LifeFlow reminder | `create_reminder` |
| Remember this preference | `remember_preference` |
| Forget this preference | `forget_preference` (always confirms) |
| Schedule a LifeFlow event | `calendar_create_event` |
| Reschedule my event | `reschedule_event` (confirms if attendees) |
| Delete my event/task/reminder | `delete_event` / `delete_task` / `delete_reminder` (always confirms) |
| Scan my fridge | `scan_fridge` (returns `lifeflow://pantry/scan`) |

Intents that mutate destructive state require a confirmation regex match (`/\b(yes|confirm|do it|go ahead|delete it|cancel it)\b/i`) on a second turn — see [`docs/DOORDASH_SAFETY.md`](DOORDASH_SAFETY.md) for the same pattern applied to DoorDash.

## Auth sharing (JS ↔ Swift)

- Login on the JS side writes the bearer + refresh token to **Keychain** with the App Group access group.
- The Swift extension reads the same Keychain entry on each invocation (no IPC, no XPC).
- On 401 from the API, the Swift extension calls `/auth/refresh` directly and rotates the token in the shared Keychain.

## Spoken response shape

The API always returns a `spokenReply: string`. The Siri extension reads this aloud. If `deepLink` is present, the extension offers an "Open in app" button — most flows like grocery/meal/task use only the spoken reply, while DoorDash/navigation always include a deep link to keep ordering/navigation in their canonical apps.

## Failure modes

- `intent === "needs_confirmation"` → Siri reads the candidates and waits.
- `intent === "ambiguous"` → Siri asks the user to repeat.
- 5xx → spoken fallback "Something went wrong with LifeFlow." No retry.
- Network unreachable → cached response from the last `/briefing/daily` if recent (<5min); otherwise spoken fallback.

## Testing

Use the Shortcuts app to invoke each intent without speech:

1. Open Shortcuts → **+ New Shortcut**.
2. Add the LifeFlow intent.
3. Run.

Or simulate from the Replit chat by hitting the same endpoint:

```bash
curl -X POST $API_URL/api/commands/execute \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text":"set a 10 minute timer","source":"siri","deviceId":"dev"}'
```
