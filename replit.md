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
- **Protected shells** on both platforms — unauthenticated users are redirected to login
- **Account settings** on both platforms (profile edit, password change, sign out)
- **Device registration** on login (fingerprint stored in metadata, upserts on re-registration)
- **Audit log** written on every auth event (register, login, login failure, logout)
- **Sync-ready DB schema** (45 tables + auth_sessions, all with sync envelope) and offline-sync design doc
- **Google Calendar sync** — POST /api/calendar/sync pulls calendars + events (next 60 days) from Google into DB; GET /api/calendar/events serves them with range filters; web has a full month grid calendar view; mobile has a week strip + day agenda view; both have a Sync button
- **Gmail sync** — POST /api/email/sync pulls inbox threads+messages from Gmail into DB (emailThreadsTable + emailMessagesTable); GET /api/email/threads lists by category; GET /api/email/threads/:id/messages reads messages with decoded body; POST /api/email/send sends via Gmail; DELETE /api/email/messages/:id trashes; web has a split-pane inbox (thread list + message reader); mobile has a Gmail tab with category pills + thread/message views
- **AI Chat** — OpenAI via Replit AI Integrations proxy (`AI_INTEGRATIONS_OPENAI_BASE_URL` + `AI_INTEGRATIONS_OPENAI_API_KEY`); `conversations` + `messages` tables in DB; SSE streaming via `POST /api/openai/conversations/:id/messages`; context-aware (injects calendar + email summary via `aiContext.ts`); web at `/ai` (sidebar conversation list + streaming chat); mobile AI tab with same UX. Libs: `lib/integrations-openai-ai-server` (OpenAI client), `lib/integrations-openai-ai-react` (React hooks).

## Gotchas

- After every change to `lib/api-spec/openapi.yaml`, run codegen before using the new types/hooks.
- Never edit files under `lib/api-zod/src/generated/` or `lib/api-client-react/src/generated/` — they are overwritten on codegen.
- Don't run `pnpm dev` at the repo root; use `restart_workflow` per artifact (workflows wire `PORT` and `BASE_PATH`).
- For Expo, do not change bundle id or downgrade React Native / Expo. Use `restart_workflow` (not `npx expo start`).
- Mobile API hooks need `setBaseUrl(...)` called once in `app/_layout.tsx` (already wired) — Expo can't use the dev proxy.

## Pointers

- `pnpm-workspace` skill — workspace structure and conventions
- `pnpm-workspace/references/openapi.md` — codegen + spec rules
- `pnpm-workspace/references/server.md` — API server route conventions
- `pnpm-workspace/references/db.md` — Drizzle schema + migration rules
- `react-vite` skill — web app conventions
- `expo` skill — mobile app conventions
- `database` skill — Postgres operations and prod migration model
