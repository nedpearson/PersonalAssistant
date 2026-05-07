# Replit Setup

LifeFlow AI is a pnpm monorepo deployed on Replit. This doc covers the Replit-specific bits: workflows, the shared proxy, integrations, and how to publish.

## Workflows

The four workflows are configured via each artifact's `.replit-artifact/artifact.toml`. **Never run `pnpm dev` at the repo root.** The root has no `dev` script by design — individual artifacts need env vars (`PORT`, `BASE_PATH`) that only the workflow wires up.

| Workflow | Command | Mount path |
|---|---|---|
| `artifacts/api-server: API Server` | `pnpm --filter @workspace/api-server run dev` | `/api` |
| `artifacts/web: web` | `pnpm --filter @workspace/web run dev` | `/` |
| `artifacts/mobile: expo` | `pnpm --filter @workspace/mobile run dev` | `/mobile` |
| `artifacts/mockup-sandbox: Component Preview Server` | `pnpm --filter @workspace/mockup-sandbox run dev` | dev-only |

Restart with the `restart_workflow` agent tool (or the Replit UI). Restart whenever you change `package.json`, `.replit-artifact/artifact.toml`, or anything in `lib/db/src/schema/`.

## Path-based routing via shared proxy

Every artifact is mounted on its own path through a single Replit-managed reverse proxy.

- **For curl / shell**: always go through the shared proxy at `localhost:80`. Never call internal service ports directly.
  - ✅ `curl localhost:80/api/healthz`
  - ❌ `curl localhost:8080/api/healthz`
- **For application code**: prefer relative URLs.
- **Mobile**: Expo bypasses the proxy. Use `EXPO_PUBLIC_API_URL` (which points at the published API URL or `$REPLIT_DEV_DOMAIN/api` in dev). `setBaseUrl(...)` is called once in `app/_layout.tsx`.

## Integrations (Replit Connectors)

The following integrations are managed by Replit and require **no manual API keys** in your env file:

- `google-calendar` — used for read + write of user calendars, events, attendees.
- `google-mail` — used for read + write of Gmail threads.
- `replit-ai` — OpenAI proxy used by `/voice/command`, AI chat SSE, and the meal/parser LLMs.

The connector token is short-lived. **Never cache the `ReplitConnectors` instance** — always re-acquire on each request. See [`docs/GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md).

## Database

Replit provisions a PostgreSQL DB and exposes it as `DATABASE_URL`. There is one schema per domain under `lib/db/src/schema/`.

```bash
pnpm --filter @workspace/db run push      # apply schema (dev)
```

Replit Publish auto-applies dev → prod schema diffs via Drizzle on deploy. There is no separate migration step for production.

## Secrets

Use the Replit Secrets pane. Required secrets are listed in [`docs/ENVIRONMENT.md`](ENVIRONMENT.md). `SESSION_SECRET` is provisioned automatically; `JWT_SECRET` and `ENCRYPTION_KEY` must be set before first deploy.

## Publishing

1. Confirm typecheck and build pass:
   ```bash
   pnpm run typecheck
   pnpm run build
   ```
2. Verify [`docs/PRODUCTION_CHECKLIST.md`](PRODUCTION_CHECKLIST.md).
3. Click **Publish** in Replit. Publish handles:
   - Building each artifact.
   - Applying Drizzle schema diffs.
   - TLS termination.
   - Health check polling on `/api/healthz`.
4. Published URLs are listed in `$REPLIT_DOMAINS` (comma-separated).

## Common pitfalls

- **Stale generated client** — after editing `openapi.yaml`, re-run `pnpm --filter @workspace/api-spec run codegen` before relying on new types/hooks.
- **Wrong port in dev server config** — every artifact reads `process.env.PORT`. Hard-coded ports cause blank previews.
- **Cross-artifact requests** — let the shared proxy do the routing. Do not add Vite proxy configs.
- **Mobile preview blank** — restart the Expo workflow; Expo's bundler caches aggressively after schema or codegen changes.
