# Threat Model

## Project Overview

LifeFlow AI is a production-oriented pnpm monorepo with a React web client, an Expo mobile client, a standalone mobile static server, and an Express API backed by PostgreSQL/Drizzle. The product handles highly sensitive personal-assistant data across many domains: calendar, Gmail, tasks, reminders, notes, groceries, pantry, DoorDash drafts, navigation history, predictions, orchestration snapshots, notifications, and voice-command audit trails. Users authenticate with custom email/password auth; the API issues JWT access tokens plus database-backed refresh sessions; the web client stores tokens in browser storage and the mobile client stores them in Expo SecureStore.

Production-scoping assumptions for this repo: `NODE_ENV=production` in deployed environments; Replit terminates TLS for external traffic; `artifacts/mockup-sandbox/` is development-only and should be ignored unless production reachability is demonstrated.

## Assets

- **User accounts and session credentials** — password hashes, access JWTs, refresh tokens, session rows, device identifiers, and webhook-linked external voice credentials. Compromise enables account takeover and persistent impersonation.
- **Highly sensitive personal-assistant data** — calendar events, email threads/messages, tasks, reminders, notes, grocery lists, pantry state, family/kid details, delivery addresses, saved locations, navigation history, predictions, and orchestration context. Exposure could reveal a user's schedule, home/work locations, habits, family structure, and communications.
- **Voice and automation control surfaces** — voice captures, command logs, external webhook credentials, and downstream action-execution flows that can mutate user data or trigger external handoffs. Abuse can cause unauthorized actions rather than mere read-only disclosure.
- **Application secrets and integration credentials** — `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, Google credentials, AI keys, DoorDash credentials, push credentials, and any connector-backed tokens. Leakage would allow impersonation, unauthorized API usage, or downstream service compromise.
- **Sensitive audit/sync telemetry** — audit logs, sync events, notification metadata, and orchestration situation records. These stores can contain PII, transcripts, titles, addresses, and behavioral history that are useful to attackers even if primary records remain protected.
- **Static web/mobile origin integrity** — HTML, JS bundles, and landing-page content served from the shared deployment origin. Script execution on that origin can directly impact web token confidentiality.

## Trust Boundaries

- **Browser/mobile client → API boundary** — `/api/*` requests originate from untrusted clients. The server must authenticate, authorize, and validate every request.
- **Public webhook caller → voice execution boundary** — Google Home / IFTTT / Zapier-style callers reach public signed webhook endpoints that can drive state-changing voice actions. Signature verification, replay protection, and credential lifecycle controls are critical here.
- **Browser → shared-origin artifact boundary** — the web app and mobile landing/static pages are path-mounted on the same deployment origin. Any XSS or third-party script execution on one artifact can threaten tokens and sessions used by another artifact on that origin.
- **API → PostgreSQL boundary** — the API has broad access to all user tables. Missing per-user filters or global tables create immediate cross-account exposure.
- **API → external-service boundary** — the server calls OpenAI, Replit Connectors/Google services, and DoorDash-related handoff flows. These boundaries must not allow SSRF-like abuse, secret disclosure, or cross-user mixing of external identities. Any Google connector acquisition must remain explicitly bound to the requesting application user rather than a shared deployment-level identity.
- **Server → environment/secrets boundary** — production secrets and deployment metadata are available to server code and must never be exposed to clients, logs, or generated artifacts.
- **Production → dev-only boundary** — `artifacts/mockup-sandbox/`, local build scripts, and generated code are out of scope unless a production runtime path actually consumes them unsafely.

## Scan Anchors

- **Production entry points**: `artifacts/api-server/src/app.ts`, `artifacts/api-server/src/routes/*.ts`, `artifacts/mobile/server/serve.js`, `artifacts/web/src/App.tsx`, `artifacts/web/src/context/AuthContext.tsx`, `artifacts/mobile/context/AuthContext.tsx`
- **Highest-risk areas**: auth/session issuance and refresh, `requireAuth`, `/api/openai/*`, `/api/google-home/*`, `/api/integrations/webhook/voice-command`, voice action execution, `artifacts/api-server/src/services/gmail.ts`, `artifacts/api-server/src/services/googleCalendar.ts`, sync/audit data exposure, same-origin script execution on web/mobile artifacts
- **Public surfaces**: `GET /api/healthz`, `GET /api/system/info`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/google-home/command`, `POST /api/integrations/webhook/voice-command`, mobile `/`, `/manifest`, and static asset paths
- **Authenticated/admin surfaces**: most domain routes are authenticated per-user surfaces; no explicit admin surface is currently implemented
- **Usually dev-only**: `artifacts/mockup-sandbox/`, `artifacts/mobile/scripts/build.js`, generated clients/schemas unless a runtime path consumes their output unsafely

## Threat Categories

### Spoofing

LifeFlow AI relies on bearer JWTs for authenticated API access, per-user Google connector grants for Gmail/Calendar access, and per-user HMAC credentials for public external voice webhooks. The application must validate access tokens and their bound session state on every protected request, keep signing material secret, ensure connector-backed Google calls are made on behalf of the correct LifeFlow user, and ensure any webhook caller proves possession of current per-user webhook credentials. Any credential minted from an authenticated session must remain tied to the user's security lifecycle rather than surviving independently after revocation-sensitive events.

### Tampering

Untrusted clients and webhook callers can submit text that feeds directly into action-execution flows touching calendars, reminders, tasks, grocery lists, DoorDash drafts, navigation, and preferences. The system must ensure state-changing operations derive identity from server-side state, enforce confirmation gates for risky actions, and prevent replay or repeated execution of signed requests. Request metadata, deep-link builders, and generated HTML must not allow attackers to alter trust decisions or script behavior.

### Information Disclosure

The application stores unusually sensitive, aggregated life-management data, including email content, schedule context, addresses, family details, and behavioral history. Every API route and table access path must enforce strict per-user isolation, and connector-backed Google reads/writes must not collapse multiple LifeFlow users onto one external mailbox or calendar. Public status and landing-page responses must reveal only minimal metadata, while logs, sync events, notification metadata, AI conversation stores, and external voice command logs must be treated as sensitive because they can contain PII or transcripts. Same-origin script execution is especially dangerous because the web app keeps bearer tokens in browser storage.

### Denial of Service

Several expensive or mutation-capable surfaces remain public or semi-public, including auth endpoints, public webhooks, and AI-backed or connector-backed features. The system must keep request sizes, parsing cost, password verification, webhook processing, streaming responses, and external API fan-out bounded so unauthenticated or low-cost attackers cannot exhaust resources. External-service calls should use clear failure handling and should not let downstream outages cascade into broad service instability.

### Elevation of Privilege

This codebase is primarily a multi-user per-account system layered over shared tables and shared API routes. Broken object-level authorization, missing `userId` scoping, global tables without ownership, or indirect command execution through public webhooks can all let one user act as another. The application must enforce per-user ownership on every read/write/delete path, ensure externally reachable automation cannot bypass intended confirmation or revocation controls, and prevent any same-origin script execution path from escalating into immediate account compromise through token theft.