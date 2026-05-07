# Replit → Antigravity Migration Guide

## What Changed

### Repository Normalization
1. **Root `package.json`** — Replaced `sh`-based preinstall script with cross-platform scripts. Added `dev`, `dev:web`, `dev:mobile`, `dev:server`, `build`, `typecheck`, `lint`, `db:*`, `start`, `clean`, and `mobile:*` commands.
2. **`.env.example`** — Expanded to include all required variables with defaults for local development.
3. **`ANTIGRAVITY_SETUP.md`** — Local development guide for Antigravity.

### iOS Native Files (New)
All 8 Swift/ObjC files referenced by the Expo config plugin have been created:

| File | Purpose |
|------|---------|
| `LifeFlowSharedConfig.swift` | App Group config, shared UserDefaults for auth tokens |
| `LifeFlowAPI.swift` | Native URLSession client → `/api/commands/execute` |
| `LifeFlowNotifications.swift` | UNUserNotificationCenter for reminders/timers |
| `LifeFlowEventKit.swift` | Calendar/Reminders bridge to Apple EventKit |
| `LifeFlowAlarmKit.swift` | iOS 26+ AlarmKit with notification fallback |
| `LifeFlowAppIntents.swift` | 20+ AppIntent structs for Siri |
| `LifeFlowAppShortcuts.swift` | AppShortcutsProvider with 80+ phrase triggers |
| `LifeFlowBridge.swift` + `.m` | React Native ↔ Swift native module bridge |

### JS Bridge (New)
- `artifacts/mobile/native/lifeFlowBridge.ts` — TypeScript wrapper with no-op Android/web stubs

### Build Config (New)
- `artifacts/mobile/eas.json` — EAS Build profiles for development, preview (TestFlight), and production

### Documentation (New)
- `docs/IOS_APP_STORE_SETUP.md` — Apple Developer + EAS setup
- `docs/APP_STORE_RELEASE_CHECKLIST.md` — Pre-submission checklist
- `CHANGELOG.md` — Version history
- `RELEASE_NOTES.md` — Latest release notes

## What Was Preserved
- All existing backend code (30 route files, 36+ service files)
- All existing web pages (22 pages)
- All existing mobile screens
- All 29 database schema files
- All 16 existing documentation files
- All existing API client hooks
- The complete 71-intent Siri command classifier
- The 1,691-line action execution engine
- The Expo config plugin (`withLifeFlowSiri.js`)

## What Still Uses Replit

| Component | Replit Dependency | Migration Path |
|-----------|-------------------|----------------|
| Google Calendar | `@replit/connectors-sdk` | Replace with `googleapis` + OAuth2 token store |
| Gmail | `@replit/connectors-sdk` | Replace with `googleapis` + OAuth2 token store |
| PostgreSQL | Replit-hosted | Migrate to Supabase/Neon/Railway |
| Object Storage | Replit App Storage | Migrate to S3/Cloudflare R2 |
| Auth | Custom JWT (self-contained) | ✅ No migration needed |
| Vite plugins | `@replit/vite-plugin-*` | Remove for production |

## Running Locally in Antigravity

```bash
# Install deps
pnpm install

# Set up environment
cp .env.example .env
# Edit .env with DATABASE_URL, JWT_SECRET, AI_API_KEY, etc.

# Generate DB client
pnpm db:generate

# Start development
pnpm dev
```

## Building for iOS

```bash
# On macOS with Xcode installed:
pnpm mobile:prebuild           # Generate native Xcode project
cd artifacts/mobile
open ios/*.xcworkspace          # Open in Xcode

# Or use EAS:
pnpm mobile:eas-build          # Build via Expo Application Services
```
