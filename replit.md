# LifeFlow AI

Synced web and mobile apps with a shared TypeScript API and a single source of truth for API contracts.

## Run & Operate

- `pnpm install` — install all workspace deps
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks + Zod schemas from `lib/api-spec/openapi.yaml`
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only; production schema is applied by Replit's Publish flow)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages

Workflows (started/restarted via `restart_workflow`):
- `artifacts/api-server: API Server` — Express API, served at `/api`
- `artifacts/web: web` — React + Vite, served at `/`
- `artifacts/mobile: expo` — Expo dev server (mobile), preview at `/mobile`

Required env vars (see `.env.example`): `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, Google OAuth + scopes, AI keys, DoorDash creds, `APP_URL`, `API_URL`, `MOBILE_DEEP_LINK_SCHEME`, `EXPO_PUBLIC_API_URL`, `PUSH_NOTIFICATION_KEY`. `DATABASE_URL` is provisioned automatically.

## Stack

- **Monorepo**: pnpm workspaces, TypeScript 5.9, Node 24
- **Web**: React 19 + Vite + Tailwind v4 + Wouter + TanStack Query
- **Mobile**: Expo SDK 54 + Expo Router + React Native 0.81 + TanStack Query
- **API**: Express 5 + pino, bundled with esbuild
- **Database**: PostgreSQL + Drizzle ORM (not Prisma — see decisions)
- **Validation**: Zod (`zod/v4`) + `drizzle-zod`
- **API codegen**: Orval — OpenAPI → React Query hooks + Zod schemas

## Where things live

- `artifacts/web/` — React web app (preview path `/`)
- `artifacts/mobile/` — Expo mobile app (preview path `/mobile`)
- `artifacts/api-server/` — Express API server (mounted at `/api`)
- `artifacts/mockup-sandbox/` — UI mockup sandbox (canvas previews)
- `lib/api-spec/openapi.yaml` — single source of truth for the API contract
- `lib/api-zod/` — generated server-side Zod schemas (do not edit)
- `lib/api-client-react/` — generated React Query hooks + custom fetch (do not edit)
- `lib/db/src/schema/` — Drizzle schema, grouped by domain (users, calendar, tasks, voice, grocery, meals, pantry, family, email, doordash, automation, notifications, audit, preferences, integrations, search, sync). All synced tables include the standard sync envelope from `_common.ts`. `email.ts` includes `emailThreadsTable`, `emailMessagesTable`, `emailSummariesTable`, `emailActionsTable`.
- `lib/shared/` — hand-written Zod schemas, enums, and DTOs shared by web + mobile (sync envelope, push/pull wire types, source enum, conflict resolution)
- `docs/SYNC.md` — sync design (server-of-truth, mobile offline queue, conflict policy, push/pull contract)
- `.env.example` — required environment variables
- `scripts/` — shared utility scripts

## Architecture decisions

- **Drizzle, not Prisma.** The Replit pnpm template ships Drizzle ORM + `drizzle-zod` and Replit's Publish flow auto-applies dev schema diffs to production. Swapping in Prisma would replace the entire DB stack and break that flow. If Prisma is required, it should be a deliberate, separate migration.
- **Contract-first API.** Web and mobile both consume the same generated hooks from `@workspace/api-client-react`. To add or change an endpoint: edit `lib/api-spec/openapi.yaml`, then run codegen, then implement the route.
- **Path-based routing via shared proxy.** Each artifact is mounted at its own path (`/`, `/mobile`, `/api`). Use `localhost:80<path>` for local curl checks, never the service port directly. Mobile uses `EXPO_PUBLIC_API_URL` (or `EXPO_PUBLIC_DOMAIN`) because Expo bundles run outside the proxy and need an absolute URL.
- **No fake integrations.** `/api/system/info` reports which third-party integrations are configured by checking env var presence; the UI surfaces this honestly instead of stubbing flows.
- **Replit Connectors for Google Calendar.** The API server uses `@replit/connectors-sdk` with `connectors.proxy("google-calendar", "/calendar/v3/...")` — the `/calendar/v3` prefix is required; bare paths like `/users/me/...` return 404. Never cache the `ReplitConnectors` instance across requests (tokens expire).

## Product

LifeFlow AI is a personal life-flow assistant that will sync calendar (Google Calendar), email (Gmail), AI chat/vision, and food delivery (DoorDash). The current scaffold is a production-ready monorepo with:
- Full email/password **authentication** shared across web and mobile (register, login, logout, refresh, `/auth/me`)
- **Full app shell** — web: `AppLayout` with 12-section sidebar (Dashboard, Calendar, Gmail, Tasks, Notes, Family, Groceries, Meals, DoorDash, Fridge Scanner, AI Inbox, Settings) + Cmd+K command palette; mobile: 5-tab bar (Today, Voice, Calendar, Groceries, More) with 8 hidden screens accessible from More
- **Reusable UI components** — `EmptyState`, `LoadingState`, `ErrorState`, `StatusBadge`, `ConfirmDialog`, `DetailDrawer` (web); `StatusBadge` (mobile)
- **DoorDash deep link handoff** — live integration on web + mobile: select unpurchased grocery items, save a preferred store (name or URL), tap "Open in DoorDash" to create a draft order and open DoorDash to the right store. Order history shown below.
- **Stub section pages** — Meals, Fridge Scanner, Family still have rich placeholder UIs with "coming soon" treatment
- **Device registration** on login (fingerprint stored in metadata, upserts on re-registration)
- **Audit log** written on every auth event (register, login, login failure, logout)
- **Sync-ready DB schema** (45 tables + auth_sessions, all with sync envelope) and offline-sync design doc
- **Google Calendar sync** — POST /api/calendar/sync pulls calendars + events (next 60 days) from Google into DB; GET /api/calendar/events serves them with range filters; web has a full month grid calendar view; mobile has a week strip + day agenda view; both have a Sync button
- **Gmail sync** — POST /api/email/sync pulls inbox threads+messages from Gmail into DB (emailThreadsTable + emailMessagesTable); GET /api/email/threads lists by category; GET /api/email/threads/:id/messages reads messages with decoded body; POST /api/email/send sends via Gmail; DELETE /api/email/messages/:id trashes; web has a split-pane inbox (thread list + message reader); mobile Gmail accessible from More tab
- **AI Chat** — OpenAI via Replit AI Integrations proxy; SSE streaming; context-aware; web at `/ai` (sidebar conversation list + streaming chat); mobile AI Inbox accessible from More tab
- **Dashboard** — real data from calendar + email APIs; stats cards link to sections; Today's agenda + recent emails; all-sections grid
- **Tasks & Reminders** — full CRUD: create/edit/delete/complete tasks with priority (0–4), due date, category, description; per-task reminders with dismiss; view filters (Today/Upcoming/Overdue/Completed/All); web: sidebar filters + detail drawer with inline reminder management; mobile: segmented filter tabs + modal sheet for create/edit
- **Notes** — full CRUD: create/edit/delete notes with title, body, tags, category, pin; convert to task; web: card grid with tag/pin filters + detail drawer; mobile: card list + modal sheet; voice transcript note type supported
- **Groceries** — full CRUD grocery module: multiple named shopping lists (with a default list auto-selected), 14 auto-seeded categories (Produce→Pet), items with name/quantity/unit/notes/category, toggle purchased (checkbox), clear purchased items, add/edit/delete; templates (create, apply, manage items); frequent items; "Build DoorDash Draft" button disabled with tooltip; web: sidebar list selector + items grouped by category with filter tabs (All/Pending/Purchased); mobile: list picker header + grouped items + add/edit modal sheet; routes at `/api/grocery/*`
- **Native iOS Siri (App Intents)** — real iOS App Intents (not Shortcut JSON) ship via the Expo config plugin `artifacts/mobile/plugins/withLifeFlowSiri.js` (registers `lifeflow://` URL scheme, App Group `group.lifeflowai.shared`, Siri capability, copies Swift sources into `ios/<proj>/Siri/`, adds them to the Xcode target). 17 intents (`AddToLifeFlow`, `AddGrocery`, `AddTask`, `AddReminder`, `AddCalendarEvent`, `AddFamilyEvent`, `AddNote`, `AskToday`, `SetLifeFlowAlarm`, `SetLifeFlowTimer`, `DoorDashOrder`/`Reorder`/`OpenDraft`, `WazeNavigate`/`NextEvent`/`FamilyPickup`, `OpenLifeFlowSection`) all POST to **`/api/commands/execute`** (`routes/commands.ts`) with `{text, deviceId, intentHint, source:"siri"}`. Auth token is shared from JS → Swift via App Group UserDefaults (`utils/siriBridge.ts` ↔ `LifeFlowBridge.swift`), wired into `AuthContext.tsx` on login/register/refresh/logout. Backend adds `wazeService` (https://waze.com/ul allowlisted, finds next calendar event with location) + new intents `waze_navigate / waze_next_event / waze_family_pickup / ask_today`. All execution branches return `lifeflow://` deep links; `app/_layout.tsx` listens via `expo-linking` and routes through `utils/deepLinkRouter.ts`. Build steps documented in `docs/IOS_SIRI.md`. Native compile must happen on a Mac with Xcode (cannot compile on Replit).
- **Alarms / Timers / Reminder deliveries** — Phase 8: backend tables `alarms`, `timers`, `reminder_deliveries`, `apple_reminder_mappings` (`lib/db/src/schema/alarms.ts`); services `alarmService`, `timerService`, `reminderDeliveryService`; routes `/api/alarms`, `/api/timers`, `/api/reminders/:id/deliveries`, `/api/reminders/:id/apple-mapping`. Voice intents `set_alarm` and `set_timer` now actually create rows and return `lifeflow://alarm/:id` / `lifeflow://timer/:id`; new intents `reminder_leave_early` (finds next calendar event with location, computes `remindAt = startsAt - leadMinutes`) and `reminder_doordash_ready` (schedules reminder at `now + etaMinutes`, links to latest draft). iOS natives `LifeFlowNotifications.swift` (UN scheduling), `LifeFlowEventKit.swift` (Apple Reminders), `LifeFlowAlarmKit.swift` (AlarmKit on iOS 26+ guarded with `#if canImport(AlarmKit)` + `#available`, falls back to UN notification — same return shape). Bridge extended with `requestNotificationsAuthorization`, `requestRemindersAuthorization`, `scheduleLocalAlarm`, `scheduleLocalTimer`, `cancelLocalSchedule`, `addAppleReminder`. Plugin copies new Swift files + adds `NSRemindersUsageDescription`, `NSRemindersFullAccessUsageDescription`, `NSAlarmKitUsageDescription`. Deep link router handles `lifeflow://alarm` / `lifeflow://timer`. `apple_reminder_mappings.appleSyncedAt` (renamed from `lastSyncedAt` to avoid collision with sync envelope).
- **Calendar agent (Phase 9)** — Siri/voice → calendar end-to-end. Schema: `calendars.kind` (personal/family/shared), `calendar_events.familyMemberId`. Pure services under `artifacts/api-server/src/services/calendar/`: `eventNavigationService` (allowlisted Waze + Google Maps URL builders), `eventLocationService`, `attendeeResolverService` (name → family-member email; flags `needs_email`), `calendarService` (createCalendar/createLocalEvent/getEventOwnedByUser w/ attendees+familyMember/listAttendees/addAttendeeToEvent), `calendarSyncService.pushEventToGoogle` (push), `calendarAgent` (orchestrates: needs_datetime → AI Inbox / needs_attendee_email → ask / no_calendar / created + Google push). Voice intents `create_calendar_event`, `create_family_event`, `create_family_calendar` route through the agent; missing date/time persists a `voice_capture` with `status="needs_confirmation"` and returns `lifeflow://ai`. Routes: `GET /api/calendar/events/:id` (detail + attendees + navigation links), `POST /api/calendar/events` (extended with `attendees[]`, `familyMember`, `audience`, `durationMinutes`; `calendarId` optional), `POST /api/calendar/calendars`, `POST /api/calendar/events/:id/attendees`, `GET /api/calendar/inbox`. Web event drawer + mobile event card show Family/familyMember badges, Waze + Maps buttons, and attendees list using `useGetCalendarEvent`.
- **Grocery agent + DoorDash grocery handoff (Phase 10)** — natural-language grocery routing end-to-end. New services under `artifacts/api-server/src/services/voice/`: `groceryParserService.parseGroceryPhrase` (LLM gpt-5.4 → `{mode: add|out_of|remove, items[{name,quantity,unit,category,confidence}], confidence}`; allowlisted to 14 seeded categories) and `groceryAgent.runGroceryAgent` (parse → resolve/auto-create category → dedupe against pending items in default list (case-insensitive name+unit; merges quantity) → auto-create when item.confidence ≥ 0.7, otherwise returns `needs_confirmation`). DoorDash grocery handoff in `services/doordash/doordashGroceryAgent.buildDoorDashGroceryDraft` reads pending grocery items (or accepts explicit items[]), resolves preferred grocery store from `doordash_store_preferences` (category="grocery"), creates a draft (never auto-checkout) with `handoff_mode` ∈ `official_api|deeplink|share_sheet|apple_reminders_export|manual_handoff` (default `deeplink`; `official_api` returns `not_configured`), persists `delivery_address` + `substitution_policy` ∈ `best_match|specific_only|no_substitutions|contact_me` on the draft, logs to `doordash_handoff_logs`, returns `{deepLinkUrl?, shareText?}` per mode. Voice executor: `add_grocery_item` rewired to call groceryAgent (handles single OR multi-item phrases like "milk and eggs", "we're out of paper towels"); new intents `repeat_last_groceries` (calls `grocery.repeatLastWeek`) and `build_doordash_grocery_order`. Siri prompt updated. Routes: `POST /grocery/parse` (preview parse; `apply:true` writes through agent), `POST /doordash/grocery-draft` (build from pending items with handoff mode + substitution + address). Schema: added `delivery_address`, `substitution_policy` (default "best_match"), `handoff_mode` (default "deeplink") to `doordash_order_drafts`.

- **Voice Master + DoorDash voice ordering** — POST /api/voice/command takes natural-language text (e.g. from Siri Shortcuts), classifies it via OpenAI gpt-5.4 into one of 20 supported intents (add_grocery_item, create_task, create_reminder, create_calendar_event, create_family_event, create_note, open_app_section, doordash_restaurant_order / _grocery_order / _convenience_order / _retail_order / _reorder / _order_status / _cart_handoff, set_alarm, set_timer, daily_briefing, meal_plan_request, recipe_request, unknown), routes to the matching domain service, persists a VoiceCapture, writes an audit log, and returns `{ intent, status, spokenReply, deepLink?, objectType?, objectId? }`. Execution rules enforced: grocery / tasks / reminders / notes auto-create; calendar events stage as tasks (no Google write yet); DoorDash orders create a *draft* with a deep link — never auto-checkout; deletes/email-send not exposed. POST /api/doordash/parse-order previews parsing; POST /api/doordash/reorder rebuilds the latest draft; GET /api/doordash/drafts/:id returns a single draft with deep link. Mobile Voice tab is a working text-driven UI (suggestion chips + reply box + "Open" deep-link button + recent captures); same backend is intended for Siri App Intent on iOS.

## Gotchas

- After every change to `lib/api-spec/openapi.yaml`, run codegen before using the new types/hooks.
- Never edit files under `lib/api-zod/src/generated/` or `lib/api-client-react/src/generated/` — they are overwritten on codegen.
- Don't run `pnpm dev` at the repo root; use `restart_workflow` per artifact (workflows wire `PORT` and `BASE_PATH`).
- For Expo, do not change bundle id or downgrade React Native / Expo. Use `restart_workflow` (not `npx expo start`).
- Mobile API hooks need `setBaseUrl(...)` called once in `app/_layout.tsx` (already wired) — Expo can't use the dev proxy.
- `EmailThreadItem` has: `id`, `providerThreadId`, `subject?`, `snippet?`, `lastMessageAt?`, `category?` — no `from` or `read` fields (those are on `EmailMessageItem`).
- `SystemInfo` only has `status: string` — no `integrations` sub-object in the generated schema.
- Web stub pages use `useToast` + disabled buttons with `<Tooltip>` for "coming soon" interactions. Mobile stubs use `Alert.alert`.
- `/account` route redirects to `/settings` (the new consolidated settings page).
- `CreateReminderRequest` requires `title` and `remindAt` fields (both mandatory in spec); reminder route is at `artifacts/api-server/src/routes/reminders.ts`.
- `EmptyState.action` must be `ReactNode` (render a `<button>` directly, not `{ label, onClick }`).
- `ConfirmDialog` uses `onOpenChange` prop (not `onCancel`).
- `LoadingState` uses `label` prop (not `message`); `ErrorState` uses `message`.
- `GroceryListItem` does NOT have `itemCount` or `purchasedCount` fields — fetch items separately if counts are needed.
- Codegen uses `lib/api-spec/fix-zod-index.mjs` post-processor to prevent naming conflicts between Zod schemas (`api.ts`) and TypeScript types (`types/`) when operations with path + query params share a generated name. This runs automatically as part of the `codegen` npm script.
- `taskService.createTask` uses `dueAt`, NOT `dueDate`. The voice action layer normalizes Siri's `dueDate` slot to `dueAt`.
- The Siri/voice classifier and DoorDash order parser both call OpenAI through `@workspace/integrations-openai-ai-server` (`gpt-5.4`, `response_format: { type: "json_object" }`). They expect `AI_INTEGRATIONS_OPENAI_BASE_URL` + `AI_INTEGRATIONS_OPENAI_API_KEY` to be set (auto-provisioned by the OpenAI integration). Keep `max_completion_tokens` not `max_tokens` for gpt-5.x.
- Voice services live under `artifacts/api-server/src/services/voice/` (audit, siriCommand, commandRouter, actionExecution, voiceMaster) and DoorDash voice helpers under `services/doordash/` (orderParser, merchantResolver, cartDraft, handoff, voiceAgent). Routes: `routes/voice.ts` + extensions in `routes/doordash.ts`.
- Phase 10 grocery agent: `AUTO_CREATE_THRESHOLD = 0.7` in `groceryAgent.ts` — items below that confidence return `action: "needs_confirmation"` instead of being inserted; the spoken reply prompts the user. Dedup key is `${normalizedName}::${normalizedUnit}` (case-insensitive). `buildDoorDashGroceryDraft` always inserts a draft even with 0 items (returns `itemCount: 0` + a "list is empty" reply) — callers should check `itemCount > 0` before showing a deep link in UI. `handoff_mode = "official_api"` always returns `status: "not_configured"` (no partner credentials wired). The route uses HTTP 501 for that case; voice executor uses `needs_confirmation`.
- Calendar agent: `calendar_events.familyMemberId` is intentionally NOT a hard FK (avoids circular schema imports) — enforce in app code. `calendarService.createLocalEvent` defaults `endsAt` to `startsAt + durationMinutes` (60 min default). The `valid source enum is `web|mobile|siri|ai|google|doordash|system` — never `"user"`. `eventNavigationService` only emits Waze/Maps URLs against the allowlisted hosts (`waze.com`, `google.com/maps`).

## Pointers

- `pnpm-workspace` skill — workspace structure and conventions
- `pnpm-workspace/references/openapi.md` — codegen + spec rules
- `pnpm-workspace/references/server.md` — API server route conventions
- `pnpm-workspace/references/db.md` — Drizzle schema + migration rules
- `react-vite` skill — web app conventions
- `expo` skill — mobile app conventions
- `database` skill — Postgres operations and prod migration model
