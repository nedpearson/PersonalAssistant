# LifeFlow AI

Personal life-flow assistant: synced web + mobile clients on a shared TypeScript API. Domains: calendar (Google), email (Gmail), tasks/reminders/notes, groceries + meals, DoorDash ordering, navigation (Waze/Maps), Siri voice + AI chat, personalization memory, notifications + cross-device sync.

## Run & Operate

- `pnpm install` — install all workspace deps
- `pnpm --filter @workspace/api-spec run codegen` — regenerate hooks + Zod from `lib/api-spec/openapi.yaml`
- `pnpm --filter @workspace/db run push` — push DB schema (dev; Replit Publish handles prod)
- `pnpm run typecheck` / `pnpm run build` — typecheck or build all packages

Workflows (use `restart_workflow`, never `pnpm dev` at root):
- `artifacts/api-server: API Server` → `/api`
- `artifacts/web: web` → `/`
- `artifacts/mobile: expo` → `/mobile`

Required env vars (see `.env.example`): `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, Google OAuth + scopes, AI keys, DoorDash creds, `APP_URL`, `API_URL`, `MOBILE_DEEP_LINK_SCHEME`, `EXPO_PUBLIC_API_URL`, `PUSH_NOTIFICATION_KEY`.

## Stack

- pnpm workspaces, TypeScript 5.9, Node 24
- Web: React 19 + Vite + Tailwind v4 + Wouter + TanStack Query
- Mobile: Expo SDK 54 + Expo Router + RN 0.81 + TanStack Query
- API: Express 5 + pino, esbuild bundle
- DB: PostgreSQL + Drizzle ORM + `drizzle-zod`
- Validation: Zod (`zod/v4`); Codegen: Orval
- AI: `@workspace/integrations-openai-ai-server` (`gpt-5.4`, `response_format:{type:"json_object"}`, `max_completion_tokens`)

## Where things live

- `artifacts/{web,mobile,api-server,mockup-sandbox}/`
- `lib/api-spec/openapi.yaml` — single source of truth for the API contract
- `lib/api-zod/`, `lib/api-client-react/` — generated (do not edit)
- `lib/db/src/schema/` — Drizzle schema by domain (users, calendar, tasks, voice, grocery, meals, pantry, family, email, doordash, alarms, navigation, automation, notifications, audit, preferences, integrations, search, sync). All synced tables use the envelope from `_common.ts`.
- `lib/shared/` — hand-written Zod, enums, sync DTOs
- `docs/SYNC.md`, `docs/IOS_SIRI.md`; `.env.example`; `scripts/` — utility scripts
- API services under `artifacts/api-server/src/services/<domain>/`; routes under `routes/`.

## Architecture decisions

- **Drizzle, not Prisma** — Replit Publish auto-applies dev→prod schema diffs.
- **Contract-first API** — edit `openapi.yaml` → run codegen → implement route. Web + mobile both consume `@workspace/api-client-react`.
- **Path-based routing via shared proxy** — every artifact mounts at its own path. Use `localhost:80<path>` for curl, never service ports. Mobile uses `EXPO_PUBLIC_API_URL` (Expo bypasses the proxy).
- **No fake integrations** — `/api/system/info` reports real env-presence; UI is honest about what's wired.
- **No hidden memory** — every learned/inferred fact is exposed via `/preferences/summary` and deletable from the web Memory page.
- **Replit Connectors for Google Calendar** — `connectors.proxy("google-calendar", ...)`; never cache the `ReplitConnectors` instance (tokens expire).
- **Deep links allowlisted** — `doordash.com`, `waze.com`, `google.com/maps`, `maps.apple.com`. Builders return `null` for any other host.
- **Source enum is `web|mobile|siri|ai|google|doordash|system`** — never `"user"`.
- **Cross-device sync is observable** — every mutator writes a `sync_events` row (fire-and-forget via `recordSyncEventSilent`); web `/activity` + mobile `app/activity.tsx` render the unified feed.

## Product (current capabilities)

- **Auth** — email/password across web + mobile; device registration on login; audit log on every auth event.
- **App shell** — web: 12-section sidebar + Cmd+K palette (navigation-only) + `SyncStatusBadge` in header; mobile: 5-tab bar + 8 hidden screens (Activity tile under More).
- **Reusable UI** — web: `EmptyState`, `LoadingState`, `ErrorState`, `StatusBadge`, `ConfirmDialog`, `DetailDrawer`, `SyncStatusBadge`; mobile: `StatusBadge`.
- **Sync-ready DB** — 50+ tables, all with sync envelope.
- **Calendar (Google)** — `/calendar/sync`, `/calendar/events`; web month grid + mobile week strip.
- **Calendar agent (Phase 9)** — Siri/voice → `services/calendar/` (`calendarAgent`, `calendarService`, `eventNavigationService`, `attendeeResolverService`, `calendarSyncService.pushEventToGoogle`). `calendars.kind` (personal/family/shared) + `calendar_events.familyMemberId` (no FK). Routes incl. event CRUD, `POST /calendar/calendars`, `POST /calendar/events/:id/attendees`, `GET /calendar/inbox`. Missing date/time → `voice_capture` with `status="needs_confirmation"`.
- **Gmail** — `/email/sync`, `/email/threads`, `/email/threads/:id/messages`, `POST /email/send`, `DELETE /email/messages/:id` (trash).
- **AI Chat** — OpenAI via Replit AI proxy; SSE streaming; `/ai` web, More on mobile.
- **Dashboard** — real calendar+email; Today's agenda; recent emails.
- **Tasks/Reminders/Notes** — full CRUD, filters, per-task reminders with dismiss, voice-transcript notes, convert note→task.
- **Groceries** — multiple lists, 14 seeded categories, items, templates, frequent items.
- **Grocery agent (Phase 10)** — `services/voice/groceryAgent` (parse → category → dedupe → auto-create at `AUTO_CREATE_THRESHOLD = 0.7`, else `needs_confirmation`). Dedup key: `${normalizedName}::${normalizedUnit}`. DoorDash grocery handoff (`services/doordash/doordashGroceryAgent`) builds drafts in 5 modes; `official_api` always returns `not_configured`. Always inserts a draft even with 0 items.
- **DoorDash Ordering Center (Phase 11)** — multi-vertical (restaurant/grocery/convenience/retail/pharmacy/household); 7 tables. Services: `doordashOrderParserService` (LLM extracts merchant/vertical/items/modifiers/address; canonicalizes "Canes" → "Raising Cane's"), `doordashAddressService`, `doordashFavoriteMerchantService`, `doordashReorderTemplateService`, `doordashOrderHistoryService`, `doordashMenuMatchService` (cache-only, `MIN_MATCH_CONFIDENCE = 0.6`), `doordashRestaurantOrderService.createRestaurantOrderDraft` (single pipeline; pass `vertical` to override). All deep links via `doordashHandoffService.buildDeepLink`.
- **Navigation Center (Phase 12)** — Waze / Google Maps / Apple Maps. 5 tables in `schema/navigation.ts`. `locationResolverService` (`alias|saved|next_event|family_pickup|doordash_pickup|address`); `navigationService` orchestrator returns `{status, provider, deepLinkUrl, destination, spokenReply}`. Apple Maps: `https://maps.apple.com/?q=...&dirflg=d`. `/navigation/*`. Voice intents: `navigate_to`, `navigate_to_alias`, `navigate_next_event`, `navigate_family_pickup`, `navigate_doordash_pickup`, `save_location`, `save_location_alias`, `set_navigation_preference` (`waze_*` are legacy aliases).
- **Google Home / Assistant / Gemini handoff (Phase 13)** — one-way webhook. 2 tables in `schema/integrations.ts`. `webhookAuthService` HMAC-SHA256 over `${timestamp}.${accountLinkToken}.${text}`, ±5min skew, constant-time compare. Public `POST /google-home/command` (header or body auth, never Bearer); auth'd `GET /google-home/status`, `POST /google-home/link-account` (returns secret ONCE), `POST /google-home/unlink-account`; generic fallback `POST /integrations/webhook/voice-command` (provider must match linked row or 403). `VoiceSource` includes `"google"`.
- **Meal planning + DoorDash bridge (Phase 14)** — `services/meals/`: `recipeService`, `mealSuggestionService.suggestMeals` (gpt-5.4 → `{cook[], order[], rationale}`), `missingIngredientsService` (`pushMissingToGroceries` → default list with `mealGenerated=1`; `pushMissingToDoordash` → `buildDoorDashGroceryDraft`), `mealActionAgent.runMealAgent` (cook|order|ambiguous heuristic). Voice: `suggest_meal`, `meal_plan_request`/`recipe_request` (forced cook), `add_missing_ingredients_to_groceries|doordash`.
- **Fridge / Pantry scanner (Phase 15)** — `services/pantry/fridgeScanService.recordScan` (auto-upserts to `pantry_items` only when `confidence >= AUTO_ADD_CONFIDENCE_THRESHOLD = 0.7`; existing rows accumulate quantity by `normalizeName`). `cookableRecipesService.findCookableRecipes` splits `cookableNow / almostCookable (<=3 missing) / others`. `services/meals/orderSimilarService.orderSimilarMeal` (theme → gpt-5.4 → `createRestaurantOrderDraft`). Voice: `scan_fridge`, `cook_with_what_i_have`, `order_similar_meal`.
- **Voice Daily Briefing (Phase 16)** — `services/briefing/dailyBriefingService.buildDailyBriefing(userId,{scope})` → calendar (mine vs `kidEvents` by `familyMemberId`), tasks, reminders, alarms, timers, groceries, meal plan (top 3), DoorDash drafts (`handoffAt IS NULL` AND `status != 'canceled'`), important emails (unread, last 24h), `nextNavigation`, `leaveSoon` (`leaveBy = startsAt - 20min` within 30min). Each event item carries `nav.waze` + `nav.googleMaps`. Single `Promise.all` fan-out; `MAX_ITEMS_PER_SECTION = 10`. Scopes: `full|kids|orders|doordash_drafts|reminders_alarms|leave_soon`. Voice: `daily_briefing`, `kids_briefing`, `order_briefing`, `doordash_drafts_briefing`, `reminders_alarms_briefing`, `leave_soon_briefing` (legacy `ask_today` aliases `daily_briefing`).
- **Global voice control (Phase 17)** — read/mutate/destructive intents: `search_in_app`, `mark_grocery_purchased`, `complete_task` (auto on exact OR single fuzzy ILIKE; multi → `needs_confirmation` + candidates), `reschedule_event` (auto if no attendees; else confirm), `cancel_doordash_draft` (always confirms), `delete_event|task|reminder` (always confirm), `show_family_schedule`. Helpers: `findItemByName`, `findTaskByTitle`, `findEventByTitle`/`rescheduleEvent`/`cancelEvent`, `findActiveDraftByMerchant`/`cancelDraft`.
- **Personalization & Memory (Phase 18)** — every learned fact transparent + deletable. Reuses `user_preferences` under namespace `learned`; key `${category}:${key}`. `learnedPreferenceService` value JSONB: `{ value, source: "voice"|"explicit"|"inferred", confidence, occurrences, firstSeenAt, lastSeenAt, label?, evidence?[] }`; upsert merges `occurrences++`, `confidence = max`. `personalizationSummaryService.buildPersonalizationSummary` fan-out across all preference sources, returning `PersonalizationItem { id, category, label, value, source, origin, editable, deleteEndpoint }`. Routes: `GET /preferences/summary`, learned CRUD under `/preferences/learned`. Voice: `remember_preference`, `forget_preference` (always confirms), `set_usual_order`. Conservative observation hook in `doordashRestaurantOrderService` (fire-and-forget). Web Memory page at `/settings/memory`.
- **Executive Orchestrator + Realtime Timeline + Predictive Assistant (Phase 20A)** — three intelligence layers on top of Phase 16-19. **Timeline** (`services/timeline/lifeTimelineService`): `buildTimeline(userId,{from,to,kinds?})` unifies events/tasks/reminders/alarms/timers/doordash drafts via Promise.all fan-out, capped at `MAX_ITEMS = 200`; helpers `findConflicts/findOverloads/findGaps/findNext`. Read-through (no cache). **Predictions** (`services/predictive/predictiveAssistantService`): 5 predictors — `forgotten_grocery`, `pantry_depletion`, `lateness`, `schedule_conflict`, `missing_meal_plan` — each returns `Prediction[]` with a stable `dedupKey` (unique per user); `runPredictions` fan-out + upsert (replaces stale row, refreshes `expiresAt` 24h default); `dismissPrediction`, `cleanupExpiredPredictions`, `runPredictionsSilent` (full), `runCalendarImpactedPredictionsSilent` (only conflicts + lateness). **Orchestrator** (`services/orchestrator/executiveOrchestratorService`): deterministic compose (no LLM — voice classifier already did the LLM work) for 5 triggers — `running_late`, `morning_kickoff`, `post_event_arrival`, `whats_my_situation`, `optimize_my_day`. Returns `{trigger, contextSummary, suggestedActions[], spokenReply, deepLink?}` and audits each invocation to `orchestration_situations`. **Voice intents**: `running_late`, `whats_my_situation`, `optimize_my_day` route through `actionExecutionService` → `runOrchestration`. **Routes**: `GET /timeline`, `GET /timeline/conflicts`, `GET /timeline/next`, `GET /predictions/active`, `POST /predictions/run`, `POST /predictions/:id/dismiss`, `GET /orchestrator/snapshot`, `POST /orchestrator/situation`. **Background hooks**: `/briefing/daily` route fires `runPredictionsSilent`; `calendarService.createLocalEvent` fires `runCalendarImpactedPredictionsSilent`; `notificationDeliveryWorker` calls `cleanupExpiredPredictions` every 10 ticks (~10min). **Surfaces**: web `/timeline` + `/predictions` (sidebar AI group), mobile `app/timeline.tsx` + `app/predictions.tsx` (More tiles), mobile Home "Running late?" red CTA → `runOrchestratorSituation`. Deep-link prefix `lifeflow://`. No auto-execution of risky/paid actions — orchestrator only suggests.
- **Notifications + Sync visibility (Phase 19)** — 12 categories: `task_reminder, calendar_reminder, alarm, timer, grocery_reminder, meal_prep, kid_reminder, doordash_draft, doordash_checkout, leave_for_event, navigation_reminder, daily_briefing`. `services/notifications/notificationSchedulerService` — `scheduleNotification`/`scheduleNotificationSilent` (idempotent dedupe on `(userId, category, linkedObjectType, linkedObjectId)`; replaces if `scheduledFor` differs); `scheduledFor` lives in `metadata->>'scheduledFor'` (no dedicated column); `cancelByLink`, `listFeed`, `unreadCount`, `markRead`, `markAllRead`, `dismiss`, `claimDueNow` (atomic `UPDATE … FOR UPDATE SKIP LOCKED RETURNING`, drops anything older than `staleAfterMs = 2h`). `notificationDeliveryWorker` polls every 60s with re-entrancy guard, started in `index.ts` after `listen`. Hooks: `taskService.createTask` (`task_reminder`), `calendarService.createLocalEvent` (`leave_for_event` when `location && !allDay && leaveBy > now`; `calendar_reminder|kid_reminder`), `alarmService.createAlarm`, `timerService.createTimer`, `doordashRestaurantOrderService.createRestaurantOrderDraft` (`doordash_draft` immediate + `doordash_checkout` +30min). `services/sync/syncEventService` — `recordSyncEvent` + `recordSyncEventSilent` (never throws) + `getSyncStatus` (Promise.all per-domain) + `listActivity`; wired into voice/task/calendar/doordash/nav mutators. Routes: `/notifications` (list, unread-count, :id/read, mark-all-read, DELETE), `/sync` (activity, status, changes). Web `/activity` page + sidebar "System > Activity" + `SyncStatusBadge`; mobile `app/activity.tsx` + Activity tile in More.
- **Siri / Voice Master** — POST `/voice/command` classifies via OpenAI gpt-5.4 → routes to a domain service → persists `VoiceCapture` + audit row → returns `{intent, status, spokenReply, deepLink?, objectType?, objectId?}`. Native iOS App Intents (Expo plugin `withLifeFlowSiri.js`); 17+ intents POST to `/api/commands/execute` with `{text, deviceId, intentHint, source:"siri"}`; auth shared JS↔Swift via App Group. See `docs/IOS_SIRI.md`.
- **Alarms / Timers / Reminder deliveries (Phase 8)** — `schema/alarms.ts`; `alarmService`, `timerService`, `reminderDeliveryService`. iOS: `LifeFlowNotifications.swift`, `LifeFlowEventKit.swift`, `LifeFlowAlarmKit.swift` (AlarmKit on iOS 26+, falls back to UNNotification).

## User preferences

_None recorded. Add explicit, persistent preferences (e.g. tone, libraries to avoid) here as they come up._

## Gotchas

- After every change to `openapi.yaml`, run codegen before using new types/hooks. Never edit files under `lib/api-zod/src/generated/` or `lib/api-client-react/src/generated/`. `lib/api-client-react/src/index.ts` re-exports `./custom-fetch` — don't lose it on regen.
- Don't run `pnpm dev` at repo root; use `restart_workflow`. For Expo, never change bundle id or downgrade RN/Expo. Mobile API hooks need `setBaseUrl(...)` once in `app/_layout.tsx`.
- **Mobile (RN react-query v5) requires explicit `queryKey` on every `useQuery` options** (e.g. `query: { refetchInterval: ..., queryKey: getXxxQueryKey(params) }`). Web tolerates omission but be consistent.
- Hand-written types: `EmailThreadItem` has no `from`/`read`. `SystemInfo` only has `status`. `GroceryListItem` has no `itemCount`/`purchasedCount`. `CreateReminderRequest` requires both `title` and `remindAt`.
- Web stub pages: `useToast` + disabled buttons + `<Tooltip>`; mobile uses `Alert.alert`. `/account` redirects to `/settings`.
- Web component props: `EmptyState.action` is `ReactNode`; `ConfirmDialog` uses `onOpenChange`; `LoadingState` uses `label`; **`ErrorState` only accepts `message`/`onRetry`/`className` — NO `action` prop.**
- `taskService.createTask` uses `dueAt`, NOT `dueDate` — voice action layer normalizes Siri's `dueDate` to `dueAt`.
- Routes use `requireAuth` middleware that sets `req.userId` and `req.sessionId` — NOT `req.user.id`. Express 5 typing: `req.params.id` is `string | string[]` — narrow with `typeof === "string"` before passing to services.
- Drizzle wraps pg errors in `_DrizzleQueryError`; check `err.code === "23505"` AND `err.cause?.code === "23505"` for unique-violation handling.
- `doordash_delivery_addresses.isDefault` and `saved_locations.isFavorite` are `integer` (0/1), not boolean — Drizzle returns numbers. Setting `isDefault=true` auto-demotes prior default in a transaction.
- `doordashRestaurantOrderService` handles ALL verticals — no per-vertical files. Menu match best-effort; below `MIN_MATCH_CONFIDENCE` rows persist with `unmatched=1`.
- `calendar_events.familyMemberId` is intentionally NOT a hard FK (avoids circular schema imports) — enforce in app code.
- Navigation: `location_aliases.aliasNormalized` is the dedup key (lowercase + collapsed whitespace); duplicate-alias create returns 409 `AliasConflict`. `/navigation/navigate` requires at least one of `address|savedLocationId|alias|useNextEvent|useFamilyPickup|useDoordashPickup` (else 422). `geocodingService` is a pass-through stub.
- Google Home webhook signs `${timestamp}.${accountLinkToken}.${text}` (NOT raw HTTP body) so IFTTT/Zapier can compute it portably. Never accepts Bearer — `signingSecret` IS the auth. `linkAccount` overwrites in place; `getStatus` continues to return the active secret.
- Phase 14 `pushMissingToGroceries`/`pushMissingToDoordash` dedupe via `findAlreadyStagedNames` (`notes ILIKE '%from recipe: <name>%'` AND `mealGenerated=1, purchased=0`). Pantry diff is conservative (treats unsure as missing). `mealActionAgent.classifyMealRequest` is a keyword heuristic used inside `actionExecutionService` ONLY for `suggest_meal`. Restaurant brand recognition stays in `doordashOrderParserService`.
- Phase 15 `upsertPantryItem` is read-then-update (NOT atomic) — concurrent scans can race; acceptable. `cookableRecipesService.findCookableRecipes` is N+1, capped at 100.
- Phase 16 `buildDailyBriefing` uses UTC day boundaries (swap to per-user TZ once timezone pref exists). `leaveBy` is naive `startsAt - 20min` (no real drive-time). `leaveSoon` only matches `startsAt >= now`. Important-email heuristic = "unread + last 24h".
- Phase 17 destructive intents (`cancel_doordash_draft`, `delete_event|task|reminder`) and `reschedule_event` (when event has attendees) ALWAYS require second-pass confirmation. Detection: `slots.confirmed === true` OR text `/\b(yes|confirm|do it|go ahead|delete it|cancel it)\b/i`. Fuzzy resolvers cap at 5; auto-execute only on exactly one row OR exact lowercase match.
- Phase 18: `learnedPreferenceService.UpsertLearnedInput.source` REQUIRED (`"voice"|"explicit"|"inferred"`); `rowSource` (channel) is separate. `recordObservation` is fire-and-forget — never put critical writes through it. DoorDash alias-learning regex is anchored to an order verb to prevent PII capture. `confidence` merges via `Math.max` — users edit via PUT. `personalizationSummaryService` builds `deleteEndpoint` URLs pointing at existing per-domain DELETE routes (all already user-scoped). Web Memory page invalidates ALL React-Query queries on success. `forget_preference` substring-matches across learned items — small false-positive risk mitigated by mandatory first-pass confirmation that lists candidates.
- **Phase 19**:
  - `notifications.scheduledFor` lives in `metadata` jsonb (no dedicated column) — queries cast `(metadata->>'scheduledFor')::timestamptz`.
  - Delivery worker uses `claimDueNow` (atomic `UPDATE … FOR UPDATE SKIP LOCKED RETURNING`) + an in-process `inFlight` re-entrancy guard. Stale notifications older than `staleAfterMs = 2h` are silently dropped — long downtime won't burst-deliver yesterday's "leave now" reminders.
  - `recordSyncEventSilent` swallows errors by design. Per architect review, **payloads can contain PII** (task titles, transcripts, merchant names, addresses) — never expose `sync_events` to clients without scrubbing, and treat the table as sensitive.
  - `sync_events` is high-write with 10 indexes; needs a TTL or partitioning strategy long-term (not yet implemented).
  - DoorDash draft creation schedules **two** notifications: `doordash_draft` (immediate) AND `doordash_checkout` (+30min).
  - Calendar `leave_for_event` only schedules when `location && !allDay && leaveBy > now`.
  - Idempotent dedupe matches only on `sentAt IS NULL` rows — already-delivered reminders won't be replaced when their parent object is updated; new ones are scheduled instead.
  - Web `Cmd+K` palette stays navigation-only; voice control is the mutation surface.
- **Phase 20A**:
  - `lifeTimelineService.buildTimeline` is read-through every request — no persisted cache. Fine because each per-domain query is indexed and the fan-out is bounded; revisit only if the dashboard widget pulls timeline at high frequency.
  - `predictions.dedupKey` is unique per `(userId, dedupKey)` — the upsert path replaces row + refreshes `expiresAt`. Predictor authors MUST emit a stable key (e.g. `lateness:<eventId>`, `conflict:<eventA>::<eventB>` sorted). Mismatched keys cause duplicate predictions.
  - Orchestrator is **deterministic** — no LLM call inside `runOrchestration`. The voice intent classifier already did the LLM work; orchestrator just composes Timeline + Predictions + active drafts + nav into a coherent plan. Don't add LLM calls here.
  - Orchestrator NEVER auto-executes risky/paid actions: `running_late` proposes Waze + attendee notify but doesn't send; `optimize_my_day` returns suggestions only. Destructive intents still flow through Phase 17's confirmation gate.
  - `runCalendarImpactedPredictionsSilent` runs **only** conflicts + lateness — used as a hot-path hook after `createLocalEvent` so we don't fan out across pantry/groceries/meal-plan on every event. Use `runPredictionsSilent` for cold paths (briefing, manual `/predictions/run`).
  - `TimelineConflictList.conflicts` (NOT `.items`) is the array field — easy to miss because every other list endpoint uses `items`.
  - `useListActivePredictions` codegen signature is `(params, options)` — pass `{}` as the first arg even when you only want options.
  - Frontend hooks: `useGetTimeline`, `useGetTimelineConflicts`, `useListActivePredictions`, `useDismissPrediction`, `useGetOrchestratorSnapshot`, `useRunOrchestratorSituation` all live in `@workspace/api-client-react`. Mobile RN-react-query v5 still needs explicit `queryKey` on every `useQuery` options.
  - **Predictor reconciliation** runs after every successful predictor in `runPredictions` AND `runCalendarImpactedPredictionsSilent`: any non-dismissed row of the same `kind` whose `dedupKey` is no longer in the latest output is hard-deleted. Dismissed rows are intentionally left alone (the user explicitly silenced them). Without this, resolved conflicts/lateness would linger up to TTL (24h).
  - `runCalendarImpactedPredictionsSilent` uses `Promise.allSettled().then()` to inspect per-predictor results — a top-level `.catch()` would be dead code because `allSettled` never rejects. Each predictor's failure is logged with `kind` + `userId`.
  - `POST /predictions/:id/dismiss` validates `:id` as a uuid via Zod (`422 InvalidParam` on malformed input) — without this, a non-uuid would bubble into a Drizzle DB error and a 500.

## Pointers

- Skills: `pnpm-workspace`, `pnpm-workspace/references/{openapi,server,db}.md`, `react-vite`, `expo`, `database`
