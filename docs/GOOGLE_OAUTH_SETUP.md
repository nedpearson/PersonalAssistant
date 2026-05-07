# Google OAuth Setup (Replit Connectors)

LifeFlow AI does **not** manage its own Google OAuth credentials. Instead it uses **Replit Connectors**, which provision a per-user Google access token that we proxy through `connectors.proxy(...)`.

This means:

- No `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in your env file.
- No callback route to register.
- No refresh token to rotate manually.
- No PKCE flow to implement.
- Per-user scopes are enforced by the connector.

## Connectors used

- `google-calendar` — Calendar v3 read + write.
- `google-mail` — Gmail v1 read + write.

Both are **already installed** in this Replit project (see the registered integrations in the project state).

## Acquiring a token at request time

```ts
import { getReplitConnectors } from "../lib/replitConnectors";

const connectors = await getReplitConnectors(req); // per-request — never cache
const res = await connectors.proxy("google-calendar", "/calendar/v3/users/me/calendarList");
```

> **Never cache the `ReplitConnectors` instance.** Tokens are short-lived and the connector handles silent refresh internally; caching produces 401s that look intermittent.

## Per-user linking

When a user lands on a screen that needs Google data:

1. The frontend calls `GET /api/integrations/google/status`.
2. If `linked: false`, the response includes `connectUrl` — the Replit-hosted consent URL for that user.
3. The user clicks → grants the requested scopes in Google → Replit captures the token → returns to the app.
4. From that point, server-side code can `connectors.proxy("google-calendar", ...)` on behalf of that user.

The `connectUrl` is dynamic; do not hardcode it.

## Scopes

| Connector | Scopes |
|---|---|
| `google-calendar` | `https://www.googleapis.com/auth/calendar` (read + write all calendars) |
| `google-mail` | `https://www.googleapis.com/auth/gmail.modify` (read, send, trash) |

We deliberately request the minimum scope that satisfies our features. Gmail uses `gmail.modify` (not `gmail.full`) so we cannot permanently delete mail — only trash.

## Env variables

Despite using Replit Connectors, a few env vars remain because they describe **the LifeFlow side** of the integration, not Google credentials:

- `APP_URL` — used for `lifeflow://` deep links printed in calendar event descriptions.
- `MOBILE_DEEP_LINK_SCHEME` — same.

See [`docs/ENVIRONMENT.md`](ENVIRONMENT.md).

## Failure modes

- **Connector token expired mid-request** → the `connectors.proxy(...)` helper retries once after silent refresh. If both attempts fail, route returns 502 `IntegrationUnavailable`.
- **User never linked** → `getReplitConnectors().has("google-calendar")` returns false; routes return 412 `IntegrationNotLinked` with the `connectUrl`.
- **Scope downgrade** (user revoked a scope in Google) → the next API call returns 403 from Google; our route surfaces 403 `IntegrationScopeMissing` and the UI prompts re-link.

## Testing

```bash
curl localhost:80/api/integrations/google/status -H "Authorization: Bearer $TOKEN"
# {"linked":true,"scopes":["calendar.read","calendar.write","gmail.modify"], "lastSync":"…"}
```

## Why not raw OAuth?

We considered a hand-rolled OAuth + PKCE flow but Replit Connectors solve every operational concern (refresh, secret rotation, per-user grant tracking, consent screen review) without adding our own attack surface. See [`threat_model.md`](../threat_model.md) for the trust boundaries this avoids.
