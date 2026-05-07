# Command Router Architecture — LifeFlow AI

## Overview

The Command Router is the AI-powered brain of LifeFlow AI's Siri integration. It takes raw spoken text and routes it to the correct module service.

## Pipeline

```
User speaks to Siri
    ↓
iOS App Intent captures text
    ↓
POST /api/commands/execute { text, source, deviceId }
    ↓
Auth middleware (JWT from App Group UserDefaults)
    ↓
siriCommandService.classifyCommand(text)
    → GPT-5.4 JSON classification
    → Returns: { intent, confidence, slots, reply }
    ↓
voiceMasterService.execute(userId, text, classified)
    ↓
actionExecutionService.executeIntent(userId, text, classified)
    → Switch on 71 intent types
    → Calls domain service (grocery, tasks, calendar, etc.)
    → Returns: { status, spokenReply, deepLink, objectId }
    ↓
voiceAuditService.log(userId, text, classified, result)
    ↓
Response to Siri → spoken reply + deep link
```

## Intent Classification

The classifier (`siriCommandService.ts`) uses GPT with a detailed system prompt that:
1. Lists all 71 supported intents with slot schemas
2. Provides decision rules for ambiguous commands
3. Resolves relative dates to ISO8601
4. Returns structured JSON: `{ intent, confidence, slots, reply }`

## Supported Intent Categories

| Category | Count | Examples |
|----------|-------|---------|
| Grocery | 3 | `add_grocery_item`, `repeat_last_groceries`, `build_doordash_grocery_order` |
| Tasks | 3 | `create_task`, `complete_task`, `delete_task` |
| Reminders | 2 | `create_reminder`, `delete_reminder` |
| Calendar | 6 | `create_calendar_event`, `create_family_event`, `reschedule_event`, etc. |
| Notes | 1 | `create_note` |
| DoorDash | 12 | Restaurant/grocery/convenience/retail/pharmacy orders, reorder, status, addresses, favorites, templates |
| Navigation | 9 | Waze, Google Maps, Apple Maps, next event, aliases, saved locations |
| Alarms/Timers | 2 | `set_alarm`, `set_timer` |
| Briefings | 6 | Daily, kids, orders, DoorDash drafts, reminders, leave-soon |
| Meals | 6 | Plan, recipe, fridge scan, cook with pantry, missing ingredients |
| Orchestration | 3 | `running_late`, `whats_my_situation`, `optimize_my_day` |
| Personalization | 3 | `remember_preference`, `forget_preference`, `set_usual_order` |
| App Control | 2 | `open_app_section`, `search_in_app` |
| **Total** | **71** | |

## Safety Rules

### Auto-Execute (no confirmation needed)
- Add grocery items
- Create tasks, reminders, notes
- Create calendar events (without attendees)
- Open app sections
- Daily briefings
- Navigation (when destination is clear)

### Require Confirmation (2-step)
- Delete anything (task, event, reminder)
- Reschedule events with attendees
- Cancel DoorDash drafts
- Forget learned preferences

### Never Auto-Execute
- DoorDash checkout (always draft-only)
- Send email (no send intent exists)
- Payment actions
- External communications

## Confirmation Flow

1. User says destructive command: "Delete the dentist event"
2. Router finds the event, creates a `pending_confirmation` record in DB
3. Returns: "Delete 'Dentist' from your calendar? Say 'yes, delete it' to confirm."
4. User says: "Yes, delete it"
5. Router checks for pending confirmation, executes the action
6. Returns: "Deleted 'Dentist'."

This is a **separate-request** confirmation — the user cannot bypass it by saying
"Delete it, yes delete it" in a single utterance.

## Deep Links

Every successful action returns a `deepLink` URL:

| Path | Module |
|------|--------|
| `lifeflow://today` | Dashboard / Daily briefing |
| `lifeflow://grocery/{id}` | Grocery item detail |
| `lifeflow://task/{id}` | Task detail |
| `lifeflow://calendar/{id}` | Calendar event |
| `lifeflow://note/{id}` | Note detail |
| `lifeflow://doordash/draft/{id}` | DoorDash draft |
| `lifeflow://family` | Family calendar |
| `lifeflow://meals` | Meal planning |
| `lifeflow://settings` | App settings |
| `lifeflow://settings/memory` | Learned preferences |
| `lifeflow://search?q={query}` | App search |

## Files

| File | Lines | Purpose |
|------|-------|---------|
| `siriCommandService.ts` | 244 | GPT-powered intent classifier |
| `actionExecutionService.ts` | 1,691 | Intent → domain service bridge |
| `voiceMasterService.ts` | ~100 | Pipeline orchestrator |
| `voiceAuditService.ts` | ~80 | Audit trail logger |
| `voicePendingConfirmationService.ts` | ~60 | 2-step confirmation state |
| `groceryAgent.ts` | ~200 | Multi-item grocery NLP |
| `groceryParserService.ts` | ~100 | Grocery text parser |
| `wazeService.ts` | ~70 | Waze deep link builder |
| `commandRouterService.ts` | ~20 | Thin wrapper / entry point |
