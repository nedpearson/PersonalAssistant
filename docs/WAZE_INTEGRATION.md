# Waze Integration

LifeFlow AI hands off to **the Waze app** for navigation. We do not embed Waze, we do not replicate Waze's routing, and we do not use scraped data. Every Waze handoff is a single deep link to `waze.com`.

## Deep link format

```
https://www.waze.com/ul?ll=<lat>,<lng>&navigate=yes&zoom=17
```

When we only have an address (no coordinates), we use the search variant:

```
https://www.waze.com/ul?q=<urlencoded-address>&navigate=yes
```

`navigate=yes` makes Waze start turn-by-turn immediately rather than just centering the map.

## Builder

`artifacts/api-server/src/services/navigation/wazeDeepLinkService.ts`:

```ts
export function buildWazeDeepLink(input: { address?: string; lat?: number; lng?: number }): string | null {
  // Returns null for any host that isn't waze.com.
}
```

This is the **only** function in the codebase that emits a Waze URL. Any caller that needs one MUST go through it.

## Where it's used

| Caller | Why |
|---|---|
| `navigationService.navigate` | Primary entry point for any "navigate to X" intent |
| `eventNavigationService` | Adds `nav.waze` to every calendar event with a `location` |
| `dailyBriefingService.buildDailyBriefing` | Each event in the briefing carries `nav.waze` so the user can tap to leave |
| `doordashRestaurantOrderService` | Pickup orders include a Waze link to the merchant address |

## Voice intents

| Intent | Behavior |
|---|---|
| `navigate_to` | Free-form destination → resolves → returns Waze deep link (subject to provider preference) |
| `navigate_to_alias` | "Navigate to mom's" → resolves alias → Waze |
| `navigate_next_event` | Next calendar event with a `location` → Waze |
| `navigate_family_pickup` | Today's kid pickup → Waze |
| `navigate_doordash_pickup` | Latest active DoorDash draft's merchant address → Waze |
| `save_location` / `save_location_alias` | Pure persistence; no Waze emission |
| `set_navigation_preference` | Switches the user's preferred provider (`waze | google_maps | apple_maps`) |

Legacy `waze_*` intents alias to the new generic `navigate_*` intents — they're kept so existing Siri shortcuts continue to work.

## Provider fallback chain

`navigationService.navigate` returns `{ status, provider, deepLinkUrl, destination, spokenReply }`. The provider chain is:

1. If `set_navigation_preference` was set → use that.
2. Otherwise → Waze (default for "drive me there" intents).
3. If Waze deep link can't be built (no coordinates and no usable address string) → Google Maps.
4. If Google Maps can't be built either → Apple Maps (`https://maps.apple.com/?q=…&dirflg=d`).
5. Otherwise → return `status: "no_destination"` with a spoken explanation.

The user's preference is stored in `navigation_preferences.preferredProvider`; learning hooks in Phase 18 may set it explicitly via `remember_preference`.

## Destination resolution

`locationResolverService.resolveDestination` accepts:

| `kind` | Source |
|---|---|
| `address` | Free-form string |
| `saved` | `saved_locations.id` |
| `alias` | `location_aliases.aliasNormalized` (lowercase + collapsed whitespace) |
| `next_event` | Next `calendar_events` row with `location` |
| `family_pickup` | Today's kid pickup event |
| `doordash_pickup` | Latest active draft merchant address |

The route `/navigation/navigate` requires at least one of `address|savedLocationId|alias|useNextEvent|useFamilyPickup|useDoordashPickup` (returns 422 otherwise). `geocodingService` is a pass-through stub today — Waze does its own geocoding, so we don't need lat/lng to hand off.

## Allowlist enforcement

`buildWazeDeepLink` returns `null` for any host not equal to `www.waze.com`. The allowlist is hard-coded and applies across:

- `wazeDeepLinkService` (Waze)
- `googleMapsLinkService` (Google Maps)
- `doordashHandoffService` (DoorDash)
- Inline Apple Maps builder (`maps.apple.com`)

See [`docs/DOORDASH_SAFETY.md`](DOORDASH_SAFETY.md) for the broader allowlist policy.

## Logging

Every navigation handoff writes a `route_handoff_logs` row with `provider`, `destination`, `status`, `deepLinkUrl`. This lets us reconstruct what we sent the user to without trusting the client.

## What we deliberately don't do

- No live ETA from Waze (Waze has no public ETA API).
- No traffic-aware "leave by" calculation — `leaveBy` is naive `startsAt - 20min`.
- No crash detection / re-routing — that lives in Waze itself.
- No Waze-app-detection on web; we just render the link and let the OS open it.
