# Threat Model

## Project Overview

LifeFlow AI is a pnpm monorepo with a React web client, an Expo mobile client, and an Express API. In the current production scaffold, the API exposes unauthenticated health and system-status endpoints, the web and mobile clients display that status data, and the mobile artifact also includes a standalone Node HTTP server that serves the Expo static build and landing page. Future integrations are expected for PostgreSQL, Google, AI services, and DoorDash, but the currently reachable production behavior is limited to status and artifact-serving flows.

Production-scoping assumptions for this repo: `NODE_ENV=production` in deployed environments; Replit terminates TLS for external traffic; `artifacts/mockup-sandbox/` is development-only and should be ignored unless production reachability is demonstrated.

## Assets

- **Application secrets and integration credentials** — `DATABASE_URL`, `JWT_SECRET`, `ENCRYPTION_KEY`, Google credentials, AI keys, and DoorDash credentials. Leakage would enable impersonation, unauthorized API usage, or compromise of downstream services.
- **Deployment and environment metadata** — environment name, integration enablement status, app version, and host/domain data derived from inbound requests. This metadata can assist targeted attacks when exposed broadly.
- **Future user data and auth tokens** — the shared fetch layer already supports bearer-token attachment, so future authenticated flows will rely on correct client/server boundary enforcement even though those routes are not yet implemented.
- **Static mobile build artifacts** — JavaScript bundles, manifests, and landing-page content served by the mobile artifact. These assets must not permit traversal, script injection, or tampering through request metadata.

## Trust Boundaries

- **Browser/mobile client → API boundary** — `/api/*` requests originate from untrusted clients. The server must treat all headers, query params, and bodies as attacker-controlled.
- **Browser/mobile client → mobile static server boundary** — the mobile landing-page server receives untrusted request headers and pathnames, then reflects some data into HTML and JavaScript responses.
- **Server → environment/secrets boundary** — server code reads secrets from environment variables and must never disclose values to clients, logs, or generated artifacts.
- **Shared library → application boundary** — `lib/api-client-react` is consumed by both web and mobile clients. Security-sensitive behavior there can affect multiple artifacts at once.
- **Production → dev-only boundary** — `artifacts/mockup-sandbox/` and local build scripts are not production surfaces unless explicitly wired into deployed workflows.

## Scan Anchors

- **Production entry points**: `artifacts/api-server/src/app.ts`, `artifacts/api-server/src/routes/*.ts`, `artifacts/mobile/server/serve.js`, `artifacts/web/src/App.tsx`, `artifacts/mobile/app/_layout.tsx`
- **Highest-risk areas**: API middleware and public routes, mobile landing-page/server header handling, shared fetch/auth helper in `lib/api-client-react/src/custom-fetch.ts`
- **Public surfaces**: `GET /api/healthz`, `GET /api/system/info`, mobile `/`, `/manifest`, and static asset paths
- **Authenticated/admin surfaces**: none currently implemented in production code
- **Usually dev-only**: `artifacts/mockup-sandbox/`, `artifacts/mobile/scripts/build.js`, generated clients/schemas unless a runtime path consumes their output unsafely

## Threat Categories

### Spoofing

The current production scaffold does not yet implement login routes, but the system is clearly preparing for future token- or session-based flows. When authenticated endpoints are introduced, the API must validate credentials server-side on every protected request and must not rely on client-side routing or UI state as proof of identity. Any future OAuth callbacks or third-party webhooks must validate issuer and request authenticity before granting access.

### Tampering

Both the API server and the mobile static server accept attacker-controlled request metadata. The system must ensure that request paths, host/proxy headers, and bodies cannot alter which files are served, which scripts are generated, or what trust decisions are made. Any future integration actions must be derived from server-side validation rather than client-supplied state.

### Information Disclosure

This project stores and depends on several high-value secrets. The application must never expose secret values, sensitive headers, or unnecessary deployment metadata in API responses, logs, or generated HTML. Public status endpoints should reveal only the minimum information required for legitimate diagnostics because environmental details and enabled-integration flags can help attackers prioritize follow-on attacks.

### Denial of Service

All public endpoints are currently unauthenticated. The system must keep request parsing, static asset serving, and any future integration status endpoints bounded in cost so that unauthenticated users cannot exhaust server resources. Any future calls to external services must use explicit timeouts and failure handling so remote dependency issues cannot cascade into service instability.

### Elevation of Privilege

There are no admin or per-user authorization flows yet, but the current scaffold already includes shared code for attaching bearer tokens and future secret-backed integrations. As features are added, every endpoint that exposes user or integration data must enforce authorization on the server side, and every filesystem or URL construction path must treat user-controlled input as hostile to prevent traversal, injection, or cross-origin abuse.