# LifeFlow AI

Personal life-flow assistant: synced web + mobile clients on a shared TypeScript API. Domains: calendar (Google), Gmail, tasks/reminders/notes, groceries + meals, pantry, DoorDash ordering, navigation (Waze/Maps/Apple), Siri/AI voice, predictive assistant + executive orchestrator, personalization memory, notifications + cross-device sync.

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
- `lib/db/src/schema/` — Drizzle schema by domain (users, calendar, tasks, voice, grocery, meals, pantry, family, email, doordash, alarms, navigation, automation, notifications, audit, preferences, integrations, search, sync, predictions, orchestration). All synced tables use the envelope from `_common.ts`.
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
- **Deep links allowlisted** — `doordash.com`, `waze.com`, `google.com/maps`, `maps.apple.com`. Builders return `null` for any other host. App deep-link prefix `lifeflow://`.
- **Source enum: `web|mobile|siri|ai|google|doordash|system`** — never `"user"`.
- **Cross-device sync is observable** — every mutator writes a `sync_events` row (fire-and-forget via `recordSyncEventSilent`); web `/activity` + mobile `app/activity.tsx` render the unified feed.
- **Orchestrator is deterministic** — no LLM inside `runOrchestration`; the voice classifier already did the LLM work. Never auto-executes risky/paid actions.

## Product (current capabilities)

Auth (email/password web+mobile, device registration, audit), app shell (web 12-section sidebar + Cmd+K nav palette + `SyncStatusBadge`; mobile 5 tabs + 8 hidden screens), reusable UI primitives (web `EmptyState`/`LoadingState`/`ErrorState`/`StatusBadge`/`ConfirmDialog`/`DetailDrawer`/`SyncStatusBadge`; mobile `StatusBadge`), 50+ sync-ready DB tables.

Domain capabilities (see services and `docs/`):
- **Calendar (Google)** — sync, CRUD, family attendees, calendar agent (`calendarAgent`/`calendarService`/`eventNavigationService`/`attendeeResolverService`/`calendarSyncService`). `calendars.kind` ∈ personal/family/shared. Missing date/time → `voice_capture` with `status="needs_confirmation"`.
- **Gmail** — sync, threads/messages, send, trash.
- **AI Chat** — OpenAI via Replit AI proxy, SSE streaming.
- **Tasks/Reminders/Notes** — CRUD, filters, per-task reminders, voice-transcript notes, note→task conversion.
- **Groceries** — multiple lists, 14 seeded categories, items, templates, frequent items, `groceryAgent` (parse → category → dedupe → auto-create at conf ≥ 0.7). Dedup key `${normalizedName}::${normalizedUnit}`.
- **DoorDash Ordering Center** — multi-vertical (restaurant/grocery/convenience/retail/pharmacy/household), 7 tables. Single pipeline `doordashRestaurantOrderService.createRestaurantOrderDraft` (pass `vertical`). Address/favorites/reorder-template/order-history/menu-match (cache-only, `MIN_MATCH_CONFIDENCE = 0.6`) services. All deep links via `doordashHandoffService.buildDeepLink`. `official_api` always returns `not_configured`.
- **Navigation Center** — Waze / Google Maps / Apple Maps. `locationResolverService` (`alias|saved|next_event|family_pickup|doordash_pickup|address`); `navigationService` returns `{status, provider, deepLinkUrl, destination, spokenReply}`.
- **Google Home / Assistant / Gemini handoff** — one-way webhook, HMAC-SHA256 over `${timestamp}.${accountLinkToken}.${text}`, ±5min skew, constant-time compare. Public `POST /google-home/command`; auth'd link/unlink/status; generic fallback `POST /integrations/webhook/voice-command`.
- **Meal planning + DoorDash bridge** — `recipeService`, `mealSuggestionService.suggestMeals` (gpt-5.4), `missingIngredientsService` (`pushMissingToGroceries`/`pushMissingToDoordash`), `mealActionAgent` (cook|order|ambiguous heuristic).
- **Fridge / Pantry scanner** — `fridgeScanService.recordScan` (auto-upsert at conf ≥ 0.7, accumulates by `normalizeName`); `cookableRecipesService.findCookableRecipes` (cookableNow / almostCookable ≤3 missing / others); `orderSimilarService.orderSimilarMeal`.
- **Voice Daily Briefing** — `dailyBriefingService.buildDailyBriefing(userId,{scope})`, scopes `full|kids|orders|doordash_drafts|reminders_alarms|leave_soon`. `MAX_ITEMS_PER_SECTION = 10`. `leaveBy = startsAt - 20min` within 30min.
- **Global voice control** — read/mutate/destructive intents incl. `complete_task` (auto on exact OR single fuzzy ILIKE), `reschedule_event` (auto if no attendees; else confirm), `cancel_doordash_draft`/`delete_*` (always confirm), `show_family_schedule`.
- **Personalization & Memory** — every learned fact transparent + deletable. `learnedPreferenceService` (namespace `learned`; key `${category}:${key}`; merges `occurrences++`, `confidence = max`); `personalizationSummaryService.buildPersonalizationSummary`. Web Memory page at `/settings/memory`.
- **Executive Orchestrator + Realtime Timeline + Predictive Assistant (Phase 20A)** — three intelligence layers. **Timeline** (`lifeTimelineService.buildTimeline(userId,{from,to,kinds?})`) unifies events/tasks/reminders/alarms/timers/doordash drafts via Promise.all fan-out, `MAX_ITEMS = 200`; helpers `findConflicts/findOverloads/findGaps/findNext`; read-through (no cache). **Predictions** (`predictiveAssistantService`): 5 predictors — `forgotten_grocery, pantry_depletion, lateness, schedule_conflict, missing_meal_plan` — each returns `Prediction[]` with stable `dedupKey`; `runPredictions` fan-out + upsert (refreshes `expiresAt` 24h) + reconciles (drops non-dismissed rows whose dedupKey vanished); `dismissPrediction`, `cleanupExpiredPredictions`, `runPredictionsSilent`, `runCalendarImpactedPredictionsSilent` (only conflicts + lateness). **Orchestrator** (`executiveOrchestratorService.runOrchestration`): 5 deterministic triggers — `running_late, morning_kickoff, post_event_arrival, whats_my_situation, optimize_my_day` — returns `{trigger, contextSummary, suggestedActions[], spokenReply, deepLink?}`, audited to `orchestration_situations`. Voice intents `running_late`, `whats_my_situation`, `optimize_my_day` route through `actionExecutionService → runOrchestration`. Routes: `GET /timeline`, `/timeline/conflicts`, `/timeline/next`; `GET /predictions/active`, `POST /predictions/run`, `POST /predictions/:id/dismiss`; `GET /orchestrator/snapshot`, `POST /orchestrator/situation`. Background hooks: `/briefing/daily` → `runPredictionsSilent`; `calendarService.createLocalEvent` → `runCalendarImpactedPredictionsSilent`; delivery worker → `cleanupExpiredPredictions` every 10 ticks (~10min). Surfaces: web `/timeline` + `/predictions` (sidebar AI group); mobile `app/timeline.tsx` + `app/predictions.tsx` (More tiles); mobile Home "Running late?" red CTA.
- **Notifications + Sync visibility** — 12 categories. `notificationSchedulerService` (`scheduleNotificationSilent` idempotent on `(userId, category, linkedObjectType, linkedObjectId)`; `scheduledFor` lives in `metadata`; `claimDueNow` atomic `UPDATE … FOR UPDATE SKIP LOCKED RETURNING`; drops anything older than `staleAfterMs = 2h`). `notificationDeliveryWorker` polls 60s with re-entrancy guard. Hooks on task/event/alarm/timer/doordash creation. `syncEventService` writes to `sync_events`; routes under `/notifications` and `/sync`.
- **Siri / Voice Master** — `POST /voice/command` classifies via gpt-5.4 → routes to a domain service → persists `VoiceCapture` + audit. Native iOS App Intents (Expo plugin `withLifeFlowSiri.js`); auth shared JS↔Swift via App Group. See `docs/IOS_SIRI.md`.
- **Alarms / Timers / Reminder deliveries** — `alarmService`, `timerService`, `reminderDeliveryService`. iOS uses `LifeFlowNotifications.swift`, `LifeFlowEventKit.swift`, `LifeFlowAlarmKit.swift` (AlarmKit on iOS 26+, falls back to UNNotification).

## User preferences

_None recorded. Add explicit, persistent preferences (e.g. tone, libraries to avoid, naming conventions) here as they come up._

## Gotchas

- **Codegen**: after every `openapi.yaml` change, run codegen before using new types/hooks. Never edit `lib/api-zod/src/generated/` or `lib/api-client-react/src/generated/`. Don't lose `lib/api-client-react/src/index.ts`'s `./custom-fetch` re-export on regen.
- **Workflows**: never `pnpm dev` at repo root. For Expo, never change bundle id or downgrade RN/Expo. Mobile API hooks need `setBaseUrl(...)` once in `app/_layout.tsx`. **Mobile (RN react-query v5) requires explicit `queryKey` on every `useQuery` options.**
- **Hand-written types**: `EmailThreadItem` has no `from`/`read`. `SystemInfo` only has `status`. `GroceryListItem` has no `itemCount`/`purchasedCount`. `CreateReminderRequest` requires `title` AND `remindAt`.
- **Web stub UX pattern**: `useToast` + disabled buttons + `<Tooltip>`; mobile uses `Alert.alert`. `/account` redirects to `/settings`.
- **Web component props**: `EmptyState.action` is `ReactNode`; `ConfirmDialog` uses `onOpenChange`; `LoadingState` uses `label`; **`ErrorState` only accepts `message`/`onRetry`/`className` — NO `action` prop.**
- **Express 5**: `req.params.id` is `string | string[]` — narrow with `typeof === "string"`. `requireAuth` sets `req.userId`/`req.sessionId`, NOT `req.user.id`.
- **Drizzle**: errors wrapped in `_DrizzleQueryError`; check `err.code === "23505"` AND `err.cause?.code === "23505"` for unique-violation. `taskService.createTask` uses `dueAt` (voice layer normalizes Siri's `dueDate`).
- **Integer booleans**: `doordash_delivery_addresses.isDefault`, `saved_locations.isFavorite` are `integer` (0/1). Setting `isDefault=true` auto-demotes prior default in a tx.
- **DoorDash**: `doordashRestaurantOrderService` handles ALL verticals (no per-vertical files). Below `MIN_MATCH_CONFIDENCE` rows persist with `unmatched=1`. Always inserts a draft even with 0 items. Schedules **two** notifications: `doordash_draft` (immediate) AND `doordash_checkout` (+30min).
- **Calendar**: `calendar_events.familyMemberId` is intentionally NOT a hard FK — enforce in app code. `leave_for_event` only schedules when `location && !allDay && leaveBy > now`.
- **Navigation**: `location_aliases.aliasNormalized` is the dedup key; duplicate-alias create returns 409 `AliasConflict`. `/navigation/navigate` requires at least one of `address|savedLocationId|alias|useNextEvent|useFamilyPickup|useDoordashPickup` (else 422). `geocodingService` is a pass-through stub.
- **Google Home webhook** signs `${timestamp}.${accountLinkToken}.${text}` (NOT raw HTTP body) for IFTTT/Zapier portability. Never accepts Bearer — `signingSecret` IS the auth.
- **Meal/pantry**: `pushMissingToGroceries`/`pushMissingToDoordash` dedupe via `notes ILIKE '%from recipe: <name>%'` AND `mealGenerated=1, purchased=0`. Pantry diff is conservative. `upsertPantryItem` is atomic via `onConflictDoUpdate` on the `(userId, normalizedName)` unique index — quantity accumulates in one SQL round-trip; concurrent scans cannot race. The conf ≥ 0.7 auto-add gate lives in `recordScan`, not the upsert. `cookableRecipesService.findCookableRecipes` runs exactly two queries (pantry index + all ingredients via `WHERE recipeId IN (...)`), grouped in memory; the 100-recipe cap is a defense-in-depth bound.
- **Daily Briefing** honors the per-user `users.timezone` (varchar, default `"UTC"`). Day boundaries are computed via `Intl.DateTimeFormat` with `timeZone` then converted back to UTC for DB queries; when `timezone === "UTC"` behavior is byte-identical to the prior UTC-only path. `PATCH /users/me` already accepts `timezone`. `leaveBy` is naive `startsAt - 20min` (no real drive-time). Important-email = "unread + last 24h".
- **Voice destructive intents** (`cancel_doordash_draft`, `delete_event|task|reminder`) and `reschedule_event` (when event has attendees) ALWAYS require second-pass confirmation. Detection: `slots.confirmed === true` OR text `/\b(yes|confirm|do it|go ahead|delete it|cancel it)\b/i`. Fuzzy resolvers cap at 5; auto-execute only on exactly one row OR exact lowercase match.
- **Personalization**: `learnedPreferenceService.UpsertLearnedInput.source` REQUIRED (`"voice"|"explicit"|"inferred"`); `rowSource` (channel) is separate. `recordObservation` is fire-and-forget — never put critical writes through it. DoorDash alias-learning regex anchored to an order verb to prevent PII capture. `confidence` merges via `Math.max`. `forget_preference` substring-matches across learned items — first-pass confirmation lists candidates.
- **Auth rate limit**: `/api/auth/{login,register,refresh}` are wrapped in `express-rate-limit` (10 req/min per IP, 429 on exceed) via `middleware/rateLimits.ts`. `app.set("trust proxy", 1)` is set so the limiter keys on the real client IP behind the Replit shared proxy. Don't remove either — both are required for the limit to work correctly in production.
- **Notifications/sync**:
  - `notifications.scheduledFor` lives in `metadata` jsonb (no dedicated column) — queries cast `(metadata->>'scheduledFor')::timestamptz`.
  - Stale notifications older than `staleAfterMs = 2h` are silently dropped.
  - Idempotent dedupe matches only on `sentAt IS NULL` rows — already-delivered reminders won't be replaced; new ones are scheduled instead.
  - `recordSyncEventSilent` swallows errors by design. **Payloads can contain PII** (titles, transcripts, addresses) — never expose `sync_events` to clients without scrubbing; treat the table as sensitive.
  - `sync_events` is high-write with 10 indexes; needs a TTL/partitioning strategy long-term.
  - Web `Cmd+K` palette stays navigation-only; voice control is the mutation surface.
- **Phase 20A**:
  - `lifeTimelineService.buildTimeline` is read-through every request — no persisted cache. Each per-domain query is indexed and fan-out is bounded; revisit only if dashboard widget polls at high frequency.
  - `predictions.dedupKey` is unique per `(userId, dedupKey)` — upsert replaces row + refreshes `expiresAt`. Predictor authors MUST emit a stable key (e.g. `lateness:<eventId>`, `conflict:<sortedEventA>::<sortedEventB>`). Mismatched keys cause duplicates.
  - **Predictor reconciliation** runs after every successful predictor in BOTH `runPredictions` AND `runCalendarImpactedPredictionsSilent`: any non-dismissed row of the same `kind` whose `dedupKey` is no longer in the latest output is hard-deleted. Dismissed rows are intentionally left alone (the user explicitly silenced them). Without this, resolved conflicts/lateness would linger up to TTL (24h).
  - `runCalendarImpactedPredictionsSilent` uses `Promise.allSettled().then()` to inspect per-predictor results — a top-level `.catch()` would be dead code because `allSettled` never rejects.
  - Orchestrator is **deterministic** — no LLM call inside `runOrchestration`. Don't add LLM calls here.
  - Orchestrator NEVER auto-executes risky/paid actions: `running_late` proposes Waze + attendee notify but doesn't send; `optimize_my_day` returns suggestions only. Destructive intents still flow through the confirmation gate.
  - `runCalendarImpactedPredictionsSilent` runs **only** conflicts + lateness — hot-path hook after `createLocalEvent` so we don't fan out across pantry/groceries/meal-plan on every event.
  - `TimelineConflictList.conflicts` (NOT `.items`) is the array field — every other list endpoint uses `items`.
  - `useListActivePredictions` codegen signature is `(params, options)` — pass `{}` as the first arg even when you only want options.
  - `POST /predictions/:id/dismiss` validates `:id` as a uuid via Zod (`422 InvalidParam`) — without this, a non-uuid bubbles into a Drizzle 500.

## Pointers

- Skills: `pnpm-workspace`, `pnpm-workspace/references/{openapi,server,db}.md`, `react-vite`, `expo`, `database`
- Docs: `docs/SYNC.md`, `docs/IOS_SIRI.md`
