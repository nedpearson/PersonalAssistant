# Google Home / Assistant / Gemini Integration

Google Home, Google Assistant, and Gemini do not let third-party apps register themselves as a **destination** the way Siri App Intents do. Instead, LifeFlow AI exposes a **one-way webhook**: the user routes a Google command (via IFTTT, Zapier, or a custom Google Home routine) into LifeFlow, which then runs the same `/voice/command` engine and replies with TTS-friendly text.

## Architecture

```
"Hey Google, tell LifeFlow to add milk to groceries"
   │
   ▼
Google Home routine / IFTTT / Zapier / Gemini app
   │  HMAC-SHA256({timestamp}.{accountLinkToken}.{text})
   ▼
POST /api/google-home/command
   ├─ webhookAuthService.verify(...)            ← rejects on skew or bad signature
   ├─ googleAssistantCommandService.normalize() ← strips "hey google, tell lifeflow to"
   └─ executeVoiceCommand({source: "google"})
   │
   ▼
{ ok, spokenReply }
```

## Tables

`lib/db/src/schema/integrations.ts`:

- `external_voice_integrations` — one row per (`userId`, `provider`). Holds `accountLinkToken` (24-byte base64url, **shown to the user**), `signingSecret` (32-byte hex, returned **once on link**, then never again).
- `external_voice_command_logs` — append-only log. `signatureValid` is `int` (0/1). `voiceCaptureId` is **not a hard FK** — voice capture rows can be hard-deleted independently.

Constraints:

- `unique(userId, provider)` — one link per provider per user.
- `unique(accountLinkToken)` — tokens are globally unique.

## Auth model

The webhook **never accepts Bearer tokens**. The shared `signingSecret` IS the auth.

The signed string is **not** the HTTP body — it's an explicit, portable string:

```
{timestamp}.{accountLinkToken}.{text}
```

This shape lets IFTTT / Zapier / Gemini compute the signature with their string-template helpers, without needing to canonicalize JSON.

`webhookAuthService`:

- HMAC-SHA256.
- Accepts ±5 minutes of clock skew (replay window).
- Constant-time signature comparison.
- Headers: `x-lifeflow-account`, `x-lifeflow-timestamp`, `x-lifeflow-signature`.
- Body fallback for routing tools that can't set custom headers: `{ accountLinkToken, timestamp, signature, text, provider }`.

## Routes

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/google-home/command` | HMAC | Public webhook. Provider always `google_home`. |
| `POST` | `/integrations/webhook/voice-command` | HMAC | Generic fallback. Body must declare `provider: ifttt \| zapier`. Provider must match the linked row or 403 `provider_mismatch`. |
| `GET` | `/google-home/status` | Bearer | Returns the active secret so a user who lost it can re-fetch without rotating. |
| `POST` | `/google-home/link-account` | Bearer | Returns the new secret **once**. Overwrites in place if the user already has one (rotation). |
| `POST` | `/google-home/unlink-account` | Bearer | Hard-deletes the row. |

## Source enum

Every voice capture and audit log generated through this path gets `source = "google"`. The `VoiceSource` enum includes `"google"` alongside `web|mobile|siri|ai|doordash|system`.

## Routine setup (user-facing)

1. In LifeFlow → Settings → Integrations → Google Home → **Link account**. Copy the secret (only shown once).
2. Create a Google Home routine with a custom action.
3. POST to `https://<your-app>.replit.app/api/google-home/command` with body:
   ```json
   {
     "text": "{{spokenText}}",
     "accountLinkToken": "<your token>",
     "timestamp": "{{timestamp}}",
     "signature": "{{hmacSha256(timestamp + '.' + accountLinkToken + '.' + spokenText, secret)}}"
   }
   ```
4. Use the returned `spokenReply` as the routine's TTS output.

The same recipe works in IFTTT (with `provider: "ifttt"` in the body) and Zapier (`provider: "zapier"`).

## Gemini app

Gemini lets the user wire a custom HTTP action with templated string variables. The recipe is identical to Google Home above — same endpoint, same body, same HMAC. Gemini simply replaces the routine engine.

## Failure modes

- Bad signature → 401 (logged with `signatureValid=0`).
- Skew > 5min → 401.
- Provider mismatch → 403.
- Unlinked account → 404.
- Voice command fails (e.g. parse error) → 200 with `spokenReply` describing the failure. We never bubble 5xx to Google Home — it would end the routine ungracefully.

## Security notes

- `signingSecret` is treated as a credential. It's returned once on link, retrievable via `GET /status` for the owning user only, never leaked in logs.
- `external_voice_command_logs` retains the **transcript** for audit; treat as sensitive PII.
- Constant-time HMAC compare prevents timing oracles.
- The webhook is rate-limited at the proxy layer; the per-request HMAC verify is bounded work.
