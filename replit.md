# LifeFlow AI

Personal life-flow assistant: synced web + mobile clients on a shared TypeScript API. Domains: calendar (Google), email (Gmail), tasks/reminders/notes, groceries + meals, DoorDash ordering, navigation (Waze/Maps), Siri voice + AI chat.

## Run & Operate

- `pnpm install` — install all workspace deps
- `pnpm --filter @workspace/api-spec run codegen` — regenerate hooks + Zod from `lib/api-spec/openapi.yaml`
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev; Replit Publish handles prod)
- `pnpm run typecheck` / `pnpm run build` — typecheck or build all packages

Workflows (use `restart_workflow`, not `pnpm dev`):
- `artifacts/api-server: API Server` → `/api`
- `artifacts/web: web` → `/`
- `artifacts/mobile: expo` → `/mobile`

Required env vars (see `.env.example`): `DATABASE_URL` (auto), `JWT_SECRET`, `ENCRYPTION_KEY`, Google OAuth + scopes, AI keys, DoorDash creds, `APP_URL`, `API_URL`, `MOBILE_DEEP_LINK_SCHEME`, `EXPO_PUBLIC_API_URL`, `PUSH_NOTIFICATION_KEY`.

## Stack

- pnpm workspaces, TypeScript 5.9, Node 24
- Web: React 19 + Vite + Tailwind v4 + Wouter + TanStack Query
- Mobile: Expo SDK 54 + Expo Router + RN 0.81 + TanStack Query
- API: Express 5 + pino, esbuild bundle
- DB: PostgreSQL + Drizzle ORM + `drizzle-zod`
- Validation: Zod (`zod/v4`)
- Codegen: Orval (OpenAPI → React Query hooks + Zod)

## Where things live

- `artifacts/{web,mobile,api-server,mockup-sandbox}/`
- `lib/api-spec/openapi.yaml` — single source of truth for the API contract
- `lib/api-zod/`, `lib/api-client-react/` — generated (do not edit)
- `lib/db/src/schema/` — Drizzle schema by domain (users, calendar, tasks, voice, grocery, meals, pantry, family, email, doordash, alarms, navigation, automation, notifications, audit, preferences, integrations, search, sync). All synced tables include the envelope from `_common.ts`.
- `lib/shared/` — hand-written Zod, enums, sync DTOs (source enum: `web|mobile|siri|ai|google|doordash|system`)
- `docs/SYNC.md` — sync design; `docs/IOS_SIRI.md` — iOS Siri build steps
- `.env.example` — required env vars; `scripts/` — shared utility scripts

## Architecture decisions

- **Drizzle, not Prisma** — Replit Publish auto-applies dev→prod schema diffs via Drizzle. Don't swap without a deliberate migration.
- **Contract-first API** — edit `openapi.yaml` → run codegen → implement route. Web + mobile both consume `@workspace/api-client-react`.
- **Path-based routing via shared proxy** — every artifact mounts at its own path. Use `localhost:80<path>` for curl, never service ports. Mobile uses `EXPO_PUBLIC_API_URL` (Expo bypasses the proxy).
- **No fake integrations** — `/api/system/info` reports real env-presence; UI is honest about what's wired.
- **Replit Connectors for Google Calendar** — `connectors.proxy("google-calendar", "/calendar/v3/...")`; `/calendar/v3` prefix required; never cache the `ReplitConnectors` instance (tokens expire).
- **Deep links are allowlisted** — DoorDash → `doordash.com`; Waze → `waze.com`; Google Maps → `google.com/maps` / `maps.google.com`; Apple Maps → `maps.apple.com`. Builders return `null` for any other host.

## Product (current capabilities)

- **Auth** — email/password across web + mobile (register/login/logout/refresh/`/auth/me`); device registration on login; audit log on every auth event.
- **App shell** — web: 12-section sidebar + Cmd+K palette; mobile: 5-tab bar (Today/Voice/Calendar/Groceries/More) + 8 hidden screens.
- **Reusable UI** — web: `EmptyState`, `LoadingState`, `ErrorState`, `StatusBadge`, `ConfirmDialog`, `DetailDrawer`; mobile: `StatusBadge`.
- **Sync-ready DB** — 50+ tables, all with sync envelope.
- **Calendar (Google)** — POST `/calendar/sync` pulls calendars + 60-day events; GET `/calendar/events` with range filters; web month grid + mobile week strip + day agenda.
- **Calendar agent (Phase 9)** — Siri/voice → calendar end-to-end via `services/calendar/` (`calendarAgent`, `calendarService`, `eventNavigationService`, `attendeeResolverService`, `calendarSyncService.pushEventToGoogle`). `calendars.kind` (personal/family/shared) + `calendar_events.familyMemberId` (no FK). Routes: `GET /calendar/events/:id`, `POST /calendar/events` (attendees, familyMember, audience, durationMinutes), `POST /calendar/calendars`, `POST /calendar/events/:id/attendees`, `GET /calendar/inbox`. Missing date/time stages a `voice_capture` with `status="needs_confirmation"`.
- **Gmail** — POST `/email/sync` pulls threads+messages; GET `/email/threads` + `/threads/:id/messages`; POST `/email/send`; DELETE `/email/messages/:id` (trash). Web split-pane inbox; mobile under More.
- **AI Chat** — OpenAI via Replit AI Integrations proxy; SSE streaming; web at `/ai`; mobile under More.
- **Dashboard** — real calendar+email data; stats cards; Today's agenda; recent emails.
- **Tasks/Reminders/Notes** — full CRUD, filters, per-task reminders with dismiss, voice-transcript notes, convert note→task.
- **Groceries** — multiple lists, 14 seeded categories, items with qty/unit/category/notes, templates, frequent items. `/api/grocery/*`.
- **Grocery agent (Phase 10)** — `services/voice/groceryAgent` (parse → resolve category → dedupe → auto-create when item.confidence ≥ `AUTO_CREATE_THRESHOLD = 0.7`, else `needs_confirmation`). Dedup key: `${normalizedName}::${normalizedUnit}`. DoorDash grocery handoff in `services/doordash/doordashGroceryAgent` builds drafts in 5 modes (`official_api|deeplink|share_sheet|apple_reminders_export|manual_handoff`); `official_api` always returns `not_configured` (HTTP 501 / voice `needs_confirmation`). `doordash_order_drafts` extended with `delivery_address`, `substitution_policy`, `handoff_mode`. Always inserts a draft even with 0 items — callers must check `itemCount > 0`.
- **DoorDash Ordering Center (Phase 11)** — full multi-vertical ordering (restaurant/grocery/convenience/retail/pharmacy/household). 7 new tables: `doordash_merchants`, `doordash_menu_items`, `doordash_item_modifiers`, `doordash_delivery_addresses` (`isDefault` is `integer` 0/1; setting true demotes prior in a transaction), `doordash_reorder_templates` (JSONB `snapshot`; modifiers omitted by design), `doordash_favorite_merchants`, `doordash_order_history`. `services/doordash/`: `doordashOrderParserService` (LLM extracts merchant + vertical + items + modifiers + address; canonicalizes "Canes" → "Raising Cane's"), `doordashAddressService`, `doordashFavoriteMerchantService`, `doordashReorderTemplateService.createTemplateFromLatestDraft`, `doordashOrderHistoryService`, `doordashMenuMatchService` (token-overlap, `MIN_MATCH_CONFIDENCE = 0.6`; cache-only, never calls DoorDash), `doordashRestaurantOrderService.createRestaurantOrderDraft` (single pipeline for all verticals — pass `vertical` to override). All deep links go through `doordashHandoffService.buildDeepLink` (allowlisted to `doordash.com`). Routes under `/doordash/*`. Voice: `doordash_*_order` + `doordash_reorder` (optional templateId) + `save_doordash_address|favorite|template`.
- **Google Home / Assistant / Gemini handoff (Phase 13)** — one-way webhook (no fake direct device control). 2 new tables in `lib/db/src/schema/integrations.ts`: `external_voice_integrations` (per-user × provider; `accountLinkToken` + `signingSecret`; `linkedAt`/`lastUsedAt`; unique on (user,provider) and on token), `external_voice_command_logs` (append-only; `signatureValid` int 0/1; `voiceCaptureId` is NOT a hard FK). Services in `services/integrations/`: `webhookAuthService` (HMAC-SHA256 over `${timestamp}.${accountLinkToken}.${text}`, ±5min skew, constant-time compare; `generateSigningSecret` 32-byte hex, `generateAccountLinkToken` 24-byte base64url), `googleHomeIntegrationService` (`getStatus`/`linkAccount` (rotates in place)/`unlinkAccount` (status="disconnected")/`findActiveByAccountLinkToken`/`touchLastUsed`), `externalVoiceWebhookService.processExternalCommand` (look up integration → verify signature → ALWAYS write `external_voice_command_logs` row → on success route through `executeVoiceCommand({source:"google"})` → patch log with captureId+intent+status → write audit), `googleAssistantCommandService` (thin wrapper; `normalizeAssistantText` strips `^(hey google,?)?(tell|ask) lifeflow (to|that)?[,:\s]+`). Routes: public webhook `POST /google-home/command` (auth via headers `x-lifeflow-account|-timestamp|-signature` or body fallback; never accepts Bearer); auth'd `GET /google-home/status`, `POST /google-home/link-account` (returns secret ONCE), `POST /google-home/unlink-account`; generic fallback `POST /integrations/webhook/voice-command` (body `provider: ifttt|zapier`, same signature scheme — provider must match the linked row or 403 `provider_mismatch`). All commands flow through the master command router, create a VoiceCapture with `source="google"`, AuditLog with `source="google"`, and propagate via the standard sync envelope. Voice audit `logVoiceAction` now reads `data.source` so `source="google"` flows into `audit_logs.source` instead of always `"siri"`. `VoiceSource` extended to include `"google"`.
- **Navigation Center (Phase 12, backend foundation)** — cross-app navigation to Waze, Google Maps, or Apple Maps. Schema (`lib/db/src/schema/navigation.ts`, 5 tables): `saved_locations` (label/address/lat/lng/category/`isFavorite` int 0-1/notes), `location_aliases` (alias + `aliasNormalized` lowercase trim), `navigation_preferences` (preferred/fallback provider + travelMode), `navigation_history`, `route_handoff_logs`. Services (`artifacts/api-server/src/services/navigation/`): `wazeDeepLinkService` (https://waze.com/ul, utm_source), `googleMapsLinkService` (https://www.google.com/maps/dir/?api=1, travelMode), `geocodingService` (pass-through stub — future hook), `savedLocationService`/`locationAliasService` (CRUD), `locationResolverService` (resolves `alias|saved|next_event|family_pickup|doordash_pickup|address` from a single input shape), `navigationService` (orchestrator: resolve → preferred provider with fallback chain → log history+handoff → return `{status, provider, deepLinkUrl, destination, spokenReply}`). Apple Maps emits `https://maps.apple.com/?q=...&dirflg=d`. Routes: `GET/POST/PUT/DELETE /navigation/saved-locations(/:id)`, `GET/POST/PUT/DELETE /navigation/aliases(/:id)`, `GET/PUT /navigation/preference`, `GET /navigation/history`, `POST /navigation/navigate`. Voice intents (additive — `waze_*` kept as legacy aliases): `navigate_to`, `navigate_to_alias`, `navigate_next_event`, `navigate_family_pickup`, `navigate_doordash_pickup`, `save_location`, `save_location_alias`, `set_navigation_preference`. End-to-end smoke verified: "Open Waze to home" → resolved alias → waze.com link returned + history row.
- **Siri / Voice Master** — POST `/voice/command` classifies via OpenAI gpt-5.4 → routes to a domain service → persists `VoiceCapture` + audit row → returns `{intent, status, spokenReply, deepLink?, objectType?, objectId?}`. Native iOS App Intents (Expo plugin `withLifeFlowSiri.js`): 17+ intents POST to `/api/commands/execute` with `{text, deviceId, intentHint, source:"siri"}`; auth shared JS↔Swift via App Group. New nav intents flow through this same path. Build steps in `docs/IOS_SIRI.md`.
- **Alarms / Timers / Reminder deliveries (Phase 8)** — backend tables in `lib/db/src/schema/alarms.ts`; services `alarmService`, `timerService`, `reminderDeliveryService`. Voice `set_alarm`/`set_timer` create rows; `reminder_leave_early` + `reminder_doordash_ready` schedule reminders. iOS: `LifeFlowNotifications.swift`, `LifeFlowEventKit.swift`, `LifeFlowAlarmKit.swift` (AlarmKit on iOS 26+, falls back to UNNotification with same return shape).
- **Fridge / Pantry scanner + cook-or-order intelligence (Phase 15)** — no new tables (uses pre-existing `fridge_scans`, `fridge_detected_items`, `pantry_items`). Services in `services/pantry/`: `fridgeScanService.recordScan` (writes `fridge_scans` + `fridge_detected_items`; auto-upserts into `pantry_items` only when `confidence >= AUTO_ADD_CONFIDENCE_THRESHOLD = 0.7`; existing pantry rows ACCUMULATE quantity rather than duplicate, keyed by `normalizeName`), `fridgeScanService.listScans` / `getScanWithDetections`, `cookableRecipesService.findCookableRecipes` (iterates user's recipes, runs each through `diffIngredientsAgainstPantry`, ranks by missingCount, splits into `cookableNow / almostCookable (<=3 missing) / others`). `services/meals/orderSimilarService.orderSimilarMeal` (resolves recipeId|recipePhrase|rawText → "theme" → gpt-5.4 picks `{merchantName, cuisine, items[1-4], rationale}` → `createRestaurantOrderDraft({preParsed, vertical:"restaurant"})`; on LLM failure returns `needs_confirmation`). Routes: `POST /pantry/scans`, `GET /pantry/scans`, `GET /pantry/scans/:id`, `POST /pantry/cookable`, `POST /meals/order-similar`. Voice intents: `scan_fridge` (returns `lifeflow://pantry/scan` deep link — actual capture is client-side; mobile POSTs scan when done), `cook_with_what_i_have` (top 3 picks + `lifeflow://meals/cookable`), `order_similar_meal` (DoorDash draft from similar restaurant). Scanner flow: open scanner → detect → suggest recipes → 4-way offer (cook this | add to groceries | DoorDash similar meal | DoorDash missing ingredients).
- **Meal planning + DoorDash bridge (Phase 14)** — no new tables (uses `recipes`, `recipe_ingredients`, `meal_preferences`, `pantry_items`). Services in `services/meals/`: `recipeService` (CRUD + `findRecipeByPhrase`), `mealSuggestionService.suggestMeals` (gpt-5.4 → `{cook[], order[], rationale}` filtered by ingredient/kidFriendly/maxBudgetCents/mealType; maps cook ideas back to existing `recipeId` by case-insensitive name match), `missingIngredientsService` (`diffIngredientsAgainstPantry` with normalized name match + unit-aware quantity check; `pushMissingToGroceries` writes to default list with `mealGenerated=1`; `pushMissingToDoordash` stages to default list with `doorDashReady=1` then calls `buildDoorDashGroceryDraft`), `mealActionAgent.runMealAgent` (classifies cook|order|ambiguous from raw text via brand+verb heuristic, returns 3-way options). Routes under `/meals/*`: `recipes` (CRUD-ish), `recipes/:id/missing-ingredients`, `missing-to-groceries`, `missing-to-doordash`, `suggest`. Voice: `suggest_meal` (ambiguous "what should we eat tonight" → 3 options), `meal_plan_request`/`recipe_request` (forced cook mode), `add_missing_ingredients_to_groceries`, `add_missing_ingredients_to_doordash` (both accept `recipeId` OR `recipePhrase` → `findRecipeByPhrase`). Restaurant brands ("Canes" → `Raising Cane's`) stay on `doordash_restaurant_order` per existing canonicalization.

## User preferences

_None recorded. Add explicit, persistent preferences (e.g. tone, libraries to avoid) here as they come up._

## Gotchas

- After every change to `openapi.yaml`, run codegen before using the new types/hooks. Never edit files under `lib/api-zod/src/generated/` or `lib/api-client-react/src/generated/`.
- `lib/api-client-react/src/index.ts` re-exports `./custom-fetch` (e.g. `setAuthTokenGetter`, `customFetch`, `getBaseUrl`). Don't lose it on regen.
- Don't run `pnpm dev` at repo root; use `restart_workflow` per artifact.
- For Expo, do not change bundle id or downgrade RN/Expo. Mobile API hooks need `setBaseUrl(...)` once in `app/_layout.tsx`.
- `EmailThreadItem`: `id`, `providerThreadId`, `subject?`, `snippet?`, `lastMessageAt?`, `category?` — no `from`/`read` (those are on `EmailMessageItem`).
- `SystemInfo` only has `status: string` — no `integrations` sub-object.
- Web stub pages use `useToast` + disabled buttons + `<Tooltip>`; mobile uses `Alert.alert`.
- `/account` redirects to `/settings`.
- `CreateReminderRequest` requires both `title` and `remindAt`.
- `EmptyState.action` must be `ReactNode` (render a `<button>`); `ConfirmDialog` uses `onOpenChange`; `LoadingState` uses `label`; `ErrorState` uses `message`.
- `GroceryListItem` has no `itemCount`/`purchasedCount` — fetch items separately.
- Codegen post-processor `lib/api-spec/fix-zod-index.mjs` runs automatically; it prevents naming conflicts when path+query operations share a generated name.
- `taskService.createTask` uses `dueAt`, NOT `dueDate` — voice action layer normalizes Siri's `dueDate` to `dueAt`.
- AI calls use `@workspace/integrations-openai-ai-server` (`gpt-5.4`, `response_format:{type:"json_object"}`, `max_completion_tokens` not `max_tokens`).
- Voice services live under `services/voice/`; DoorDash voice helpers under `services/doordash/`. Routes: `routes/voice.ts`, `routes/commands.ts`, `routes/doordash.ts`, `routes/navigation.ts`.
- `doordash_delivery_addresses.isDefault`, `saved_locations.isFavorite` are `integer` (0/1), not boolean — Drizzle returns numbers. Setting an `isDefault` address auto-demotes the previous default in a transaction.
- `doordashRestaurantOrderService` handles ALL verticals — there are no per-vertical files. Menu match is best-effort cache lookup; items below `MIN_MATCH_CONFIDENCE` persist with `unmatched=1`.
- `calendar_events.familyMemberId` is intentionally NOT a hard FK (avoids circular schema imports) — enforce in app code.
- Source enum is `web|mobile|siri|ai|google|doordash|system` — never `"user"`.
- Navigation: `location_aliases.aliasNormalized` is the dedup key (lowercase + collapsed whitespace). Duplicate-alias create returns 409 `AliasConflict`. `/navigation/navigate` requires at least one of `address|savedLocationId|alias|useNextEvent|useFamilyPickup|useDoordashPickup` (returns 422 otherwise). `geocodingService` is a pass-through stub — no external geocoder is wired yet.
- Google Home webhook signs `${timestamp}.${accountLinkToken}.${text}` (NOT raw HTTP body) so IFTTT/Zapier "custom code" can compute it portably. The webhook never accepts Bearer auth — the per-user `signingSecret` IS the auth. `linkAccount` overwrites in place (rotation); the previous secret is invalidated immediately. `getStatus` continues to return the active secret so users who lose it can re-fetch without rotating.
- Drizzle wraps pg errors in `_DrizzleQueryError`; check `err.code === "23505"` AND `err.cause?.code === "23505"` for unique-violation handling.
- Routes use `requireAuth` middleware that sets `req.userId` (string) and `req.sessionId` — NOT `req.user.id`. Always read `req.userId` in route handlers.
- Phase 14 `pushMissingToGroceries` / `pushMissingToDoordash` dedupe via `findAlreadyStagedNames` (matches on `notes ILIKE '%from recipe: <name>%'` AND `mealGenerated=1, purchased=0`). Re-invocation skips items already staged for that recipe. Pantry diff is conservative: normalized substring match + unit-aware quantity check; treats unsure cases as missing (so users aren't stranded mid-cook).
- `meals/mealActionAgent.classifyMealRequest` is a keyword heuristic used inside `actionExecutionService` ONLY for `suggest_meal` intent (the cook/recipe intents force `mode="cook"`). Restaurant brand recognition lives in `doordashOrderParserService` and runs at the `siriCommandService` classification layer — do not duplicate it.
- Phase 15 `fridgeScanService.recordScan` does the actual scan capture client-side; the API just persists the detection list. Auto-add to pantry requires `confidence >= 0.7` (the `AUTO_ADD_CONFIDENCE_THRESHOLD` constant). Lower-confidence detections are still saved to `fridge_detected_items` so the user can confirm them in the UI. `upsertPantryItem` does a read-then-update (NOT atomic) — concurrent scans for the same user can race; acceptable because the worst case is two pantry rows for the same ingredient that the user can merge. `cookableRecipesService.findCookableRecipes` is N+1 (one `getRecipe` + one `diffIngredientsAgainstPantry` per recipe) — capped at 100, fine for personal libraries.

## Pointers

- Skills: `pnpm-workspace`, `pnpm-workspace/references/{openapi,server,db}.md`, `react-vite`, `expo`, `database`
