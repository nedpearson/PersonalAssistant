# Mobile App Setup (Expo)

LifeFlow AI mobile is an Expo SDK 54 app using Expo Router and React Native 0.81. iOS is the primary target (Siri integration); Android works for the standard screens.

## Stack

- Expo SDK 54
- Expo Router 6 (file-based routing in `artifacts/mobile/app/`)
- React Native 0.81
- TanStack Query (shared generated hooks from `@workspace/api-client-react`)
- Expo SecureStore (bearer + refresh tokens)
- Custom Expo plugin `withLifeFlowSiri.js` for the native iOS App Intents extension

> **Do not change the bundle id or downgrade RN/Expo.** The Siri plugin, push notification cert, and App Group identifier are bound to the bundle id. Downgrading RN breaks AlarmKit (iOS 26+).

## Local dev

```bash
restart_workflow artifacts/mobile: expo
```

The workflow runs `pnpm --filter @workspace/mobile run dev`, which sets `EXPO_PUBLIC_API_URL` and `MOBILE_DEEP_LINK_SCHEME`. Open the Replit-provided Expo dev URL or the canvas mobile preview.

## API base URL

The mobile client uses the generated React Query hooks. `setBaseUrl(EXPO_PUBLIC_API_URL)` is called **once** in `artifacts/mobile/app/_layout.tsx`. Do not call it elsewhere — calling it after first render leaves stale closures in flight.

## Token storage

- Access token + refresh token are stored in **Expo SecureStore** (Keychain on iOS, Keystore on Android).
- Tokens are also published to an **App Group** so the Siri intent extension and the JS app share auth — see [`docs/SIRI_APP_INTENTS.md`](SIRI_APP_INTENTS.md).

## Deep links

Scheme is `lifeflow://`. Examples used by voice/notifications:

| Action | Deep link |
|---|---|
| Open scan | `lifeflow://pantry/scan` |
| Family schedule | `lifeflow://today/family/:memberId` |
| In-app search | `lifeflow://<section>?q=…` |

External handoffs (DoorDash, Waze, Google Maps, Apple Maps) are produced by the API and the client `Linking.openURL()`s them. See the per-integration docs.

## Building for the App Store

1. Configure `app.config.ts` `ios.bundleIdentifier`, App Group, push entitlement.
2. Provision the dev cert + Siri intent target in App Store Connect.
3. Build with EAS:
   ```bash
   eas build --profile production --platform ios
   ```
4. Submit:
   ```bash
   eas submit --platform ios --latest
   ```
5. The Siri extension target is created by `withLifeFlowSiri.js` during prebuild — see the Siri doc for the build steps.

## React Query gotcha (mobile only)

React Query v5 in the RN bundle requires an explicit `queryKey` on every `useQuery` options object:

```ts
const { data } = useGetSyncStatus({
  query: {
    refetchInterval: 30_000,
    queryKey: getGetSyncStatusQueryKey(), // REQUIRED on mobile
  },
});
```

Web tolerates omission, but keep both consistent.

## Push notifications

`PUSH_NOTIFICATION_KEY` is the APNs auth key. The notification delivery worker (see [`docs/SYNC_ENGINE.md`](SYNC_ENGINE.md)) writes notifications to the DB; a future delivery transport will push them to APNs. Today, the mobile app polls `GET /notifications` every 30s on the Activity screen.

## Troubleshooting

- **Bundling fails: "Unable to resolve generated/api"** — codegen hasn't run. `pnpm --filter @workspace/api-spec run codegen` then restart the Expo workflow.
- **401 on every request** — `setBaseUrl` mismatch, or refresh token rotated. Sign out and back in.
- **Siri intent never fires** — the App Group is mis-provisioned, or `XPC` token sharing is broken. See [`docs/SIRI_APP_INTENTS.md`](SIRI_APP_INTENTS.md).
