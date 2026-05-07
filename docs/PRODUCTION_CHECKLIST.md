# Production Checklist

Run through this list before clicking **Publish** on Replit.

## 1. Build + typecheck

- [ ] `pnpm install` clean (no warnings about peer deps).
- [ ] `pnpm --filter @workspace/api-spec run codegen` re-run after the latest `openapi.yaml` change.
- [ ] `pnpm run typecheck` is green across all packages.
- [ ] `pnpm run build` is green.
- [ ] `pnpm run typecheck:libs` is green (catches composite project graph errors).

## 2. Environment + secrets

- [ ] Every variable in [`docs/ENVIRONMENT.md`](ENVIRONMENT.md) marked "Required at all times" is set in Replit Secrets.
- [ ] `JWT_SECRET` is at least 32 bytes of high-entropy random.
- [ ] `ENCRYPTION_KEY` is 32 bytes, base64.
- [ ] `APP_URL` and `API_URL` point at the **production** domain (not the dev preview).
- [ ] `EXPO_PUBLIC_API_URL` (in the mobile app build) points at production.
- [ ] No `DOORDASH_*` secrets are set unless the first-party API has been wired (see [`docs/DOORDASH_SAFETY.md`](DOORDASH_SAFETY.md)).

## 3. Database

- [ ] `pnpm --filter @workspace/db run push` against dev produces no diffs (clean state).
- [ ] Production DB is the Replit-managed Postgres bound to the deployment.
- [ ] No raw SQL outside `lib/db/src/schema/` migrations or `services/`.

## 4. Integrations

- [ ] `google-calendar` connector installed and a test user has linked successfully.
- [ ] `google-mail` connector installed.
- [ ] `replit-ai` connector available; `gpt-5.4` returns `json_object` responses to a smoke prompt.
- [ ] `GET /api/integrations/google/status` returns `linked: true` for the test user.

## 5. Auth

- [ ] Register → login → refresh → logout cycle works end-to-end on web and mobile.
- [ ] Token storage: web uses browser storage; mobile uses Expo SecureStore. Verify by reloading the page (web) and force-quitting the app (mobile) — sessions persist.
- [ ] `/api/auth/me` returns the user.
- [ ] Audit log row written on every auth event.

## 6. Sync + notifications

- [ ] Create a task on web → it appears in `GET /sync/activity`.
- [ ] Create a task with `remindAt` → `task_reminder` notification scheduled.
- [ ] Wait for `remindAt` → notification delivered (`sentAt` populated, sync_event row written).
- [ ] Create a DoorDash voice draft → both `doordash_draft` (immediate) and `doordash_checkout` (+30min) notifications scheduled.
- [ ] Notification delivery worker logs `notifications.delivered` every minute when there's work.
- [ ] Re-entrancy guard verified: scheduled 100 notifications at once → no duplicate delivery in logs.

## 7. Voice

- [ ] `POST /api/voice/command` with a sample text returns `intent` + `spokenReply` in <3s.
- [ ] `POST /api/commands/execute` (the Siri endpoint) returns the same shape.
- [ ] Destructive intent (`delete_task`) requires a second-turn `yes`/`confirm`.
- [ ] `cancel_doordash_draft` confirms first time.
- [ ] `forget_preference` confirms first time and lists candidates.

## 8. Google Home / Assistant

- [ ] `POST /api/google-home/link-account` returns a secret **once**.
- [ ] `POST /api/google-home/command` with a valid HMAC + linked account returns `spokenReply`.
- [ ] Bad signature → 401.
- [ ] Skew > 5min → 401.
- [ ] Provider mismatch on `/integrations/webhook/voice-command` → 403.

## 9. DoorDash safety

- [ ] No code path exists that POSTs to a DoorDash payment or checkout URL.
- [ ] `doordashHandoffService.buildDeepLink` returns `null` for any host other than `doordash.com`.
- [ ] `MIN_MATCH_CONFIDENCE = 0.6` and `AUTO_CREATE_THRESHOLD = 0.7` unchanged from the safety doc.
- [ ] `doordashGroceryAgent`'s `official_api` mode returns `not_configured`.

## 10. Navigation

- [ ] `buildWazeDeepLink` returns `null` for any non-`waze.com` host.
- [ ] `buildGoogleMapsDeepLink` returns `null` for any non-`google.com/maps` host.
- [ ] Apple Maps inline builder returns `null` for any non-`maps.apple.com` host.
- [ ] `/navigation/navigate` returns 422 when no destination is provided.
- [ ] `route_handoff_logs` row written on every successful navigate.

## 11. Mobile

- [ ] EAS build for production profile succeeds.
- [ ] App launches on a real device and the API base URL is the production URL.
- [ ] Login → token in Keychain → Siri intent fires → API call carries the bearer.
- [ ] `/activity` screen polls and updates.
- [ ] `setBaseUrl(...)` is called exactly once, in `app/_layout.tsx`.

## 12. Web

- [ ] All routed pages render without a console error: `/`, `/calendar`, `/email`, `/tasks`, `/groceries`, `/doordash`, `/navigation`, `/ai`, `/activity`, `/settings`, `/settings/memory`.
- [ ] Cmd+K palette opens; navigation-only as designed.
- [ ] `SyncStatusBadge` in the header shows "All synced · Xs ago" with a real timestamp.

## 13. Threat model

- [ ] [`threat_model.md`](../threat_model.md) reviewed.
- [ ] Public surfaces (`/api/healthz`, `/api/system/info`, `/api/auth/register|login|refresh`, `/api/google-home/command`, mobile static `/`, `/manifest`, asset paths) accept hostile input safely.
- [ ] All authenticated routes (`/api/auth/me`, `/users/me`, `/devices/register`, every `/api/{tasks,calendar,email,grocery,…}/*`) enforce `requireAuth`.
- [ ] No user-controlled string flows into a filesystem path or HTML response unescaped.

## 14. Documentation

- [ ] `replit.md` reflects the latest phase.
- [ ] Every new schema or service is mentioned in either the relevant integration doc or `replit.md`.
- [ ] No placeholder strings left in any of the docs (search `TODO`, `TBD`, `FIXME` in `docs/`).

## 15. Final smoke (post-publish)

- [ ] Hit the production `/api/healthz` → 200.
- [ ] Hit the production `/api/system/info` → reports real env-presence (no fake `enabled: true` for an unset integration).
- [ ] Log in to the production web app, run one of each: create task, create event, create grocery item, voice command, navigate, DoorDash draft.
- [ ] Verify each shows up in `/activity` with the correct source.
- [ ] Verify a notification fires within 60 seconds of its scheduled time.

If every box is ticked, ship it.
