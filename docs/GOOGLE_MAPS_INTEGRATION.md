# Google Maps + Apple Maps Integration

LifeFlow AI hands off to **Google Maps** (and **Apple Maps** as the iOS fallback) for navigation when the user prefers them over Waze, or when Waze can't build a deep link.

## Deep link formats

### Google Maps

```
https://www.google.com/maps/dir/?api=1&destination=<lat>,<lng>&travelmode=driving
```

Or, for address-only:

```
https://www.google.com/maps/dir/?api=1&destination=<urlencoded-address>&travelmode=driving
```

`travelmode` can be `driving | walking | bicycling | transit`. Voice intents that don't specify a mode default to `driving`.

### Apple Maps

```
https://maps.apple.com/?q=<urlencoded-address>&dirflg=d
```

`dirflg=d` is driving directions; `w` (walk), `r` (transit) supported. Apple Maps only — never embedded in any other URL.

## Builders

| Provider | File | Function |
|---|---|---|
| Google Maps | `artifacts/api-server/src/services/navigation/googleMapsLinkService.ts` | `buildGoogleMapsDeepLink({ address?, lat?, lng?, mode? })` |
| Apple Maps | `artifacts/api-server/src/services/navigation/navigationService.ts` (inline) | inline; allowlist-checked for `maps.apple.com` |

Both return `null` for non-allowlisted hosts.

## Travel mode

`googleMapsLinkService` exports a `TravelMode` type:

```ts
export type TravelMode = "driving" | "walking" | "bicycling" | "transit";
```

Voice intent slots:

- `mode: "driving"` (default)
- `mode: "walking"` — picked up from phrasing like "walk me to the park."
- `mode: "transit"` — picked up from "by bus" or "by train."
- `mode: "bicycling"` — picked up from "bike to."

Apple Maps's `dirflg` is mapped from the same `TravelMode`:

| TravelMode | Apple `dirflg` |
|---|---|
| `driving` | `d` |
| `walking` | `w` |
| `transit` | `r` |
| `bicycling` | `d` (Apple Maps has no bike `dirflg`) |

## Provider preference + fallback

`navigationService.navigate` orchestrates the provider chain. See [`docs/WAZE_INTEGRATION.md`](WAZE_INTEGRATION.md) for the full chain. In summary:

1. User's `navigation_preferences.preferredProvider`, if set.
2. Waze (default for drive intents).
3. Google Maps (fallback if Waze can't build).
4. Apple Maps (fallback if Google Maps can't build).

The user can flip the default with `set_navigation_preference` voice intent or directly in the Navigation settings page.

## Where it's used

- `navigationService.navigate` — primary entry point.
- `eventNavigationService` — every event with `location` carries both `nav.waze` and `nav.googleMaps` so the UI can offer either.
- `dailyBriefingService.buildDailyBriefing` — same.
- DoorDash pickup intent — uses the merchant address with the user's preferred provider.

## Resolution + the 422

`/navigation/navigate` requires at least one of `address | savedLocationId | alias | useNextEvent | useFamilyPickup | useDoordashPickup`. Without any of those, it returns 422. This prevents accidental empty deep links from reaching the user.

## Safety

- Both builders enforce their allowlist.
- `geocodingService` is a pass-through stub — we don't store lat/lng for free-form addresses; the maps app does its own geocoding on receive.
- Every handoff is logged in `route_handoff_logs` for audit.
- Apple Maps deep links are constructed inline rather than via a builder because there is exactly one host (`maps.apple.com`) and one parameter shape; an inline call with the allowlist check is simpler and safer than another module.

## What we don't do

- No embedded Google Maps JS API (would require an API key + billing).
- No reverse-geocoding (would require an API key).
- No live traffic predictions — that lives in Google Maps itself.
- No turn-by-turn replay in our app — every navigation lives in the user's chosen maps app.
