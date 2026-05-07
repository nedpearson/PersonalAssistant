# DoorDash Safety

These are **non-negotiable** rules for the DoorDash integration. Violating any of them is a P0 bug.

## The 5 absolute rules

1. **No auto-payment.** LifeFlow AI never stores card numbers, never holds DoorDash credentials, never completes a checkout on the user's behalf.
2. **No fake ordering.** Every "order" in the system is a **draft** until the user opens DoorDash and taps Checkout themselves.
3. **No fake merchant catalog.** Menu data is read-only and surfaced only when we have it cached. Items below `MIN_MATCH_CONFIDENCE = 0.6` are persisted as `unmatched=1` so the user can fix them, not silently substituted.
4. **Allowlisted deep links only.** `doordashHandoffService.buildDeepLink` is the **only** way a DoorDash URL leaves the API. It returns `null` for any host other than `doordash.com`.
5. **Destructive intents always confirm first.** `cancel_doordash_draft` confirms on the first turn even when the merchant is unambiguous.

## How "draft only" is enforced

- The order pipeline ends at an `INSERT INTO doordash_drafts` and a `https://www.doordash.com/...` deep link.
- There is **no** code path that hits a DoorDash payment, checkout, or order-submission endpoint.
- The `doordashGroceryAgent` `official_api` mode exists as a placeholder but **always returns `not_configured`** — see [`docs/DOORDASH_FULL_ORDERING.md`](DOORDASH_FULL_ORDERING.md). When DoorDash publishes a first-party API for direct ordering, the integration must add an explicit user opt-in, a per-order confirmation step, and a hardware-attested checkout, before the placeholder is replaced.
- `doordash_order_history` is populated only by **manual** "I got my food" mark-as-delivered actions. We never assume an order completed.

## Deep link allowlist

| Provider | Host | Builder |
|---|---|---|
| DoorDash | `doordash.com` | `doordashHandoffService.buildDeepLink` |
| Waze | `waze.com` | `wazeDeepLinkService.buildWazeDeepLink` |
| Google Maps | `google.com/maps` | `googleMapsLinkService.buildGoogleMapsDeepLink` |
| Apple Maps | `maps.apple.com` | (inline in `navigationService`) |

Each builder validates the host. **Any other host returns `null`.** The voice/notification layers treat `null` as "no deep link" and fall back to a spoken-only response.

## Confirmation pattern (shared with delete + reschedule)

`cancel_doordash_draft`, `delete_event`, `delete_task`, `delete_reminder`, and `reschedule_event` (when the event has attendees) all use the same confirmation rule:

- **First turn**: returns `intent: "needs_confirmation"` with the candidate description.
- **Second turn**: executes if either `slots.confirmed === true` (Siri can pass it as a structured slot) **or** the raw user text matches `/\b(yes|confirm|do it|go ahead|delete it|cancel it)\b/i`.

The regex is intentionally narrow — "sure", "ok", "go" do **not** count. The user must explicitly affirm.

## Confidence thresholds

| Threshold | Value | Use |
|---|---|---|
| `MIN_MATCH_CONFIDENCE` (menu match) | 0.6 | Below → row persists with `unmatched=1`; user fixes in draft UI |
| `AUTO_CREATE_THRESHOLD` (grocery agent) | 0.7 | Below → `needs_confirmation` instead of auto-create |
| `AUTO_ADD_CONFIDENCE_THRESHOLD` (pantry scan) | 0.7 | Below → not auto-added to pantry |

The DoorDash safety thresholds are **deliberately higher than 0.5** so any guess that's near the coin-flip line gets human review.

## Personalization safety (Phase 18)

The DoorDash draft creator silently calls `recordObservation` to learn merchant preferences:

- `usual_order:merchant:<canon>` — recorded on **every** draft.
- `merchant_aliases` — recorded **only** when raw text ≤80 chars **and** matches `/(order|get|grab|pick up|deliver|bring( me)?|i want)( me| some| a)?\s+([a-z…]{3,21}(?:\s+[a-z…]{3,21})?)\b/`.

The verb anchor and length cap prevent free-form text — names, addresses, occasion phrases, anything emotional — from ending up in the merchant alias table. STOPWORDS skip generic terms (`food | lunch | dinner | breakfast | something | snacks | delivery`).

Every learned fact is exposed at `/preferences/summary` with a `deleteEndpoint`. The user can purge any inferred fact from `/settings/memory` without speaking.

## Address handling

- `doordash_delivery_addresses.isDefault` is `int` (0/1). Setting `isDefault=true` auto-demotes the prior default in a **single transaction** so we never have two defaults.
- Free-form addresses are forwarded to DoorDash for geocoding — we don't store geo coordinates, only the label and the typed string.

## Audit trail

Every draft creation writes:

- A `voice_capture` row (if voice-driven).
- A `sync_event` with `objectType: "doordash_draft"`, `payload: { merchantName, itemCount, vertical }` (no PII beyond merchant name).
- An audit row in `audit_logs`.

A user can review every draft they ever created (success or canceled) in `GET /sync/activity?objectType=doordash_draft`.

## Prohibited additions

These ideas have been **explicitly rejected** for safety:

- ❌ Auto-checkout when "the user said yes once."
- ❌ Storing DoorDash account credentials.
- ❌ Browser automation against DoorDash's web checkout.
- ❌ Pre-populating tip percentages.
- ❌ Default-on auto-reorder (any auto-reorder must be a per-template explicit opt-in).
- ❌ Inferring "the user wants the same as last time" without explicit `doordash_reorder` intent.

If a future feature needs to relax any of the above, it requires (1) explicit user opt-in via Settings, (2) a per-draft confirmation, and (3) an entry in this doc explaining the new boundary.
