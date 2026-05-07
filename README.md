# LifeFlow AI

Personal life-flow assistant. Synced web + iOS clients on a shared TypeScript API. Siri is the global voice command surface; the app coordinates calendar, mail, tasks, groceries, meals, family, navigation, alarms, timers, and DoorDash ordering.

> **No placeholders. No fake ordering. No fake navigation. No auto-payment. No dead UI. No broken sync.**
> Every domain is wired to a real backend service or an explicit, allowlisted deep link. Anything not yet wired says so on `/api/system/info` and in the UI.

## Repo layout

```
artifacts/
  api-server/       Express 5 API (Node 24, esbuild bundle)
  web/              React 19 + Vite + Tailwind v4
  mobile/           Expo SDK 54 + Expo Router (iOS first; Android compatible)
  mockup-sandbox/   Component preview server (dev-only)
lib/
  api-spec/         OpenAPI source of truth (openapi.yaml) + Orval codegen
  api-zod/          Generated Zod (do not edit)
  api-client-react/ Generated React Query hooks (do not edit)
  db/               Drizzle schema by domain
  shared/           Hand-written Zod, enums, sync DTOs
docs/               All architectural / setup / safety documentation
scripts/            Repo-wide utility scripts
```

## Quick start (Replit)

```bash
pnpm install
pnpm --filter @workspace/db run push        # apply schema
pnpm --filter @workspace/api-spec run codegen
```

Then start the four workflows from the Replit UI (or `restart_workflow` from chat):

| Workflow | Mount path |
|---|---|
| `artifacts/api-server: API Server` | `/api` |
| `artifacts/web: web` | `/` |
| `artifacts/mobile: expo` | `/mobile` |
| `artifacts/mockup-sandbox: Component Preview Server` | (dev-only) |

> Never run `pnpm dev` at repo root. Each artifact's workflow wires the env vars (`PORT`, `BASE_PATH`, etc.) the dev server needs.

## What's wired today

- **Auth** — email/password across web + mobile, JWT access + DB-backed refresh sessions, device registration, audit log.
- **Google Calendar** — real OAuth via Replit Connectors; sync, CRUD, family/kid calendars, attendees.
- **Gmail** — sync, threads, send, trash.
- **Google Home / Assistant / Gemini** — one-way webhook (`POST /google-home/command`), HMAC signing, account linking.
- **Google Maps + Apple Maps + Waze** — allowlisted deep links, navigation orchestrator with provider fallback.
- **DoorDash** — restaurant + grocery + convenience/retail/pharmacy/household drafts, menu match, addresses, favorites, reorder templates. **Drafts only — no auto-checkout, no payment.**
- **Tasks / Reminders / Notes / Groceries / Meals / Pantry / Family / Alarms / Timers** — full CRUD + voice agents.
- **Siri** — native iOS App Intents (17+) routed to `/api/commands/execute`. Falls back to the same `/voice/command` engine the web AI chat uses.
- **AI Chat** — OpenAI via Replit AI Integrations proxy, SSE streaming.
- **Notifications + Sync** — 12-category scheduler with idempotent dedupe + atomic delivery worker; cross-device activity feed visible on web (`/activity`) and mobile (`More → Activity`).

## Documentation map

| Topic | File |
|---|---|
| Replit-specific setup, workflows, integrations | [docs/REPLIT_SETUP.md](docs/REPLIT_SETUP.md) |
| Environment variables (canonical reference) | [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) |
| Mobile (Expo) build + deploy | [docs/MOBILE_APP_SETUP.md](docs/MOBILE_APP_SETUP.md) |
| Cross-device sync engine | [docs/SYNC_ENGINE.md](docs/SYNC_ENGINE.md) |
| Siri App Intents (iOS) | [docs/SIRI_APP_INTENTS.md](docs/SIRI_APP_INTENTS.md) |
| Alarms / Timers / Reminders | [docs/ALARMS_TIMERS.md](docs/ALARMS_TIMERS.md) |
| Google OAuth (Replit Connectors) | [docs/GOOGLE_OAUTH_SETUP.md](docs/GOOGLE_OAUTH_SETUP.md) |
| Google Calendar + Gmail | [docs/GOOGLE_CALENDAR_GMAIL.md](docs/GOOGLE_CALENDAR_GMAIL.md) |
| Google Home / Assistant / Gemini handoff | [docs/GOOGLE_HOME_INTEGRATION.md](docs/GOOGLE_HOME_INTEGRATION.md) |
| Google Maps integration | [docs/GOOGLE_MAPS_INTEGRATION.md](docs/GOOGLE_MAPS_INTEGRATION.md) |
| Waze integration | [docs/WAZE_INTEGRATION.md](docs/WAZE_INTEGRATION.md) |
| DoorDash full ordering (multi-vertical) | [docs/DOORDASH_FULL_ORDERING.md](docs/DOORDASH_FULL_ORDERING.md) |
| DoorDash safety (no auto-payment) | [docs/DOORDASH_SAFETY.md](docs/DOORDASH_SAFETY.md) |
| Production checklist | [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md) |

## Internal references

- [`replit.md`](replit.md) — agent + project memory; canonical short-form architecture summary.
- [`threat_model.md`](threat_model.md) — assets, trust boundaries, threats.
- [`docs/SYNC.md`](docs/SYNC.md), [`docs/IOS_SIRI.md`](docs/IOS_SIRI.md) — early-phase design notes (kept for history).
