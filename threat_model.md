# Threat Model

## Project Overview

LifeFlow AI is a pnpm monorepo with a React web client, an Expo mobile client, and an Express API. The current production scaffold now includes custom email/password authentication across web and mobile, bearer-token-protected profile and device routes, unauthenticated health/status endpoints, and a standalone Node HTTP server that serves the Expo static build and landing page. The web client stores bearer tokens in browser storage, the mobile client stores them in Expo SecureStore, and the API issues JWT access tokens plus database-backed refresh sessions. Future integrations are expected for PostgreSQL, Google, AI services, and DoorDash.

Production-scoping assumptions for this repo: `NODE_ENV=production` in deployed environments; Replit terminates TLS for external traffic; `artifacts/mockup-sandbox/` is development-only and should be ignored unless production reachability is demonstrated.

## Assets

- **Application secrets and integration credentials** — `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, Google credentials, AI keys, and DoorDash credentials. Leakage would enable impersonation, unauthorized API usage, or compromise of downstream services.
- **Deployment and environment metadata** — environment name, integration enablement status, app version, and host/domain data derived from inbound requests. This metadata can assist targeted attacks when exposed broadly.
- **User accounts and active auth tokens** — user profiles, password hashes, access JWTs, refresh tokens, and server-side auth session rows. Compromise enables account takeover across web and mobile.
- **Static mobile build artifacts and landing page HTML** — JavaScript bundles, manifests, and landing-page content served by the mobile artifact. These assets must not permit traversal, script injection, cache poisoning, or tampering through request metadata.

## Trust Boundaries

- **Browser/mobile client → API boundary** — `/api/*` requests originate from untrusted clients. The server must treat all headers, query params, and bodies as attacker-controlled.
- **Browser/mobile client → mobile static server boundary** — the mobile landing-page server receives untrusted request headers and pathnames, then reflects some data into HTML and JavaScript responses.
- **Server → environment/secrets boundary** — server code reads secrets from environment variables and must never disclose values to clients, logs, or generated artifacts.
- **Shared library → application boundary** — `lib/api-client-react` is consumed by both web and mobile clients. Security-sensitive behavior there can affect multiple artifacts at once.
- **Web/mobile token storage boundary** — access and refresh tokens cross from trusted server responses into client-side persistence. Storage choices determine whether same-origin script execution becomes immediate account compromise.
- **Production → dev-only boundary** — `artifacts/mockup-sandbox/` and local build scripts are not production surfaces unless explicitly wired into deployed workflows.

## Scan Anchors

- **Production entry points**: `artifacts/api-server/src/app.ts`, `artifacts/api-server/src/routes/*.ts`, `artifacts/mobile/server/serve.js`, `artifacts/web/src/App.tsx`, `artifacts/web/src/context/AuthContext.tsx`, `artifacts/mobile/context/AuthContext.tsx`
- **Highest-risk areas**: auth/session issuance and refresh logic, bearer-token enforcement in `requireAuth`, web token storage, mobile landing-page header handling, any route that reflects request metadata into HTML or trust decisions
- **Public surfaces**: `GET /api/healthz`, `GET /api/system/info`, `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, mobile `/`, `/manifest`, and static asset paths
- **Authenticated/admin surfaces**: `/api/auth/logout`, `/api/auth/me`, `/api/users/me`, `/api/users/me/password`, `/api/devices/register`; no admin-only surface is currently implemented
- **Usually dev-only**: `artifacts/mockup-sandbox/`, `artifacts/mobile/scripts/build.js`, generated clients/schemas unless a runtime path consumes their output unsafely

## Threat Categories

### Spoofing

The current production scaffold uses JWT bearer tokens for authenticated API access. The API must protect the signing key as a production secret, validate credentials server-side on every protected request, and ensure refresh sessions remain cryptographically and logically bound to the correct user account. Any future OAuth callbacks or third-party webhooks must validate issuer and request authenticity before granting access.

### Tampering

Both the API server and the mobile static server accept attacker-controlled request metadata. The system must ensure that request paths, host/proxy headers, and bodies cannot alter which files are served, which scripts are generated, or what trust decisions are made. Auth/session mutation flows such as refresh, logout, password change, and device registration must be atomic and derived from server-side state rather than client-supplied claims alone.

### Information Disclosure

This project stores and depends on several high-value secrets and now also maintains bearer tokens in client runtimes. The application must never expose secret values, sensitive headers, or unnecessary deployment metadata in API responses, logs, generated HTML, or repository-tracked config files. Public status endpoints should reveal only the minimum information required for legitimate diagnostics because environmental details and enabled-integration flags can help attackers prioritize follow-on attacks.

### Denial of Service

Several security-sensitive endpoints remain public, including login, registration, and refresh. The system must keep request parsing, password-verification work, static asset serving, and any future integration status endpoints bounded in cost so that unauthenticated users cannot exhaust server resources. Any future calls to external services must use explicit timeouts and failure handling so remote dependency issues cannot cascade into service instability.

### Elevation of Privilege

The current scaffold already includes authenticated per-user routes and same-origin path-mounted artifacts. Every endpoint that exposes user or integration data must enforce authorization on the server side, every token-verification path must bind credentials to the correct principal and revocation state, and every filesystem or URL construction path must treat user-controlled input as hostile to prevent traversal, injection, or cross-origin abuse. Same-origin XSS in the mobile landing page is especially dangerous because the web app stores bearer tokens in browser storage on that shared origin.