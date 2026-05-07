# Environment Variables

Canonical reference. Every variable LifeFlow AI reads from `process.env` is listed here. `.env.example` mirrors this list.

## Required at all times

| Variable | Provided by | Used by |
|---|---|---|
| `DATABASE_URL` | Replit (auto) | `@workspace/db`, every service |
| `JWT_SECRET` | You (Replit Secrets) | `artifacts/api-server` for access token signing |
| `ENCRYPTION_KEY` | You (Replit Secrets) | `artifacts/api-server` for symmetric encryption of sensitive columns. 32 bytes, base64 |
| `SESSION_SECRET` | Replit (auto) | Express session cookie signing |
| `APP_URL` | You | Web client absolute URL — used in calendar event descriptions, email signatures |
| `API_URL` | You | API server absolute URL — used by Siri extension + Google Home webhook docs |

## Mobile-only

| Variable | Used by |
|---|---|
| `EXPO_PUBLIC_API_URL` | `artifacts/mobile/app/_layout.tsx` → `setBaseUrl(...)` |
| `MOBILE_DEEP_LINK_SCHEME` | Default `lifeflow`; used to construct `lifeflow://...` URIs |
| `PUSH_NOTIFICATION_KEY` | APNs auth key (eventual push transport for the notification worker) |

## Replit-managed (no env entry needed)

The following integrations come through **Replit Connectors**. There are **no API keys to set**:

- `google-calendar` — Calendar v3
- `google-mail` — Gmail v1
- `replit-ai` (used as an OpenAI proxy by `@workspace/integrations-openai-ai-server`)

See [`docs/GOOGLE_OAUTH_SETUP.md`](GOOGLE_OAUTH_SETUP.md) and [`docs/REPLIT_SETUP.md`](REPLIT_SETUP.md) for how connectors work.

## DoorDash

| Variable | Notes |
|---|---|
| `DOORDASH_DEVELOPER_ID` | Reserved for the future first-party DoorDash API. Today the integration is deep-link-only and this variable is not read. |
| `DOORDASH_KEY_ID` | Same. |
| `DOORDASH_SIGNING_SECRET` | Same. |

The `doordashGroceryAgent`'s `official_api` mode always returns `not_configured` regardless of these values until first-party ordering is wired. See [`docs/DOORDASH_SAFETY.md`](DOORDASH_SAFETY.md).

## Optional / development

| Variable | Notes |
|---|---|
| `LOG_LEVEL` | `pino` log level. Default `info`. Set `debug` locally. |
| `NODE_ENV` | `development` in Replit dev workflows; `production` after Publish. |
| `PORT` | Set automatically per artifact by the Replit workflow. **Do not hard-code.** |
| `BASE_PATH` | Set automatically per artifact (e.g. `/`, `/mobile`, `/api`). |
| `REPLIT_DEV_DOMAIN` | Set automatically. The current dev preview hostname. |
| `REPLIT_DOMAINS` | Set after publish. Comma-separated production domains. |
| `REPLIT_EXPO_DEV_DOMAIN` | Set automatically when the Expo workflow runs. Mobile bypasses the shared proxy through this. |

## Secret hygiene

- Never log a secret. The logger is `pino` and the codebase passes structured data, but never spread `process.env` into a log object.
- Never print a secret in an HTTP response — `/api/system/info` reports **presence** booleans only.
- Never include a secret in a `sync_events.payload` — the payload is end-user-visible via `/sync/activity`.
- Tokens (JWT access + refresh) are managed end-to-end by `authService` and never leave the auth response shape.

## Validation at boot

`artifacts/api-server/src/index.ts` validates required env vars at startup and **fails loudly** if any are missing. There is no silent fallback to a development default for `JWT_SECRET` or `ENCRYPTION_KEY`. Better to crash on boot than to issue tokens with a known-weak secret.

## Adding a new variable

1. Add to this doc.
2. Add to `.env.example` with a placeholder + comment.
3. Add the validation in the API startup file (`requireEnv("MY_VAR")`).
4. Add a Replit Secrets entry in your project.
