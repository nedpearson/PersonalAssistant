# Changelog — LifeFlow AI

All notable changes to this project will be documented in this file.

## [1.0.0] - 2026-05-07

### Added — Antigravity Migration
- Cross-platform monorepo dev scripts (`dev`, `dev:web`, `dev:mobile`, `dev:server`, `build`, `typecheck`, `lint`, `db:*`, `start`)
- Comprehensive `.env.example` with all 25+ environment variables
- `ANTIGRAVITY_SETUP.md` — local development guide

### Added — iOS Siri App Intents
- 8 native iOS Swift/ObjC source files for real Siri integration
- `LifeFlowSharedConfig.swift` — App Group shared configuration
- `LifeFlowAPI.swift` — Native HTTP client for command execution
- `LifeFlowNotifications.swift` — Local notification helpers
- `LifeFlowEventKit.swift` — Apple Calendar/Reminders bridge
- `LifeFlowAlarmKit.swift` — iOS 26+ AlarmKit bridge with fallback
- `LifeFlowAppIntents.swift` — 20+ App Intents for Siri
- `LifeFlowAppShortcuts.swift` — Phrase catalog (80+ Siri phrases)
- `LifeFlowBridge.swift` + `.m` — React Native native module bridge
- `native/lifeFlowBridge.ts` — TypeScript wrapper with platform stubs

### Added — App Store Preparation
- `eas.json` — EAS Build profiles (development, preview, production)
- `IOS_APP_STORE_SETUP.md` — Apple Developer + bundle ID + capabilities
- `APP_STORE_RELEASE_CHECKLIST.md` — Pre-submission checklist
- `REPLIT_TO_ANTIGRAVITY_MIGRATION.md` — Migration guide

### Existing — Already Production-Ready
- 71-intent AI command classifier (GPT-powered)
- 1,691-line action execution engine covering all modules
- 30 API route files, 36+ backend services
- 22 web pages (React + Vite + TailwindCSS)
- Full Expo mobile app with 10+ screens
- 29 database schema files (Drizzle ORM)
- Deep link system (`lifeflow://` with 15+ paths)
- Stateful 2-step confirmation for destructive actions
- Full audit trail for every voice command
- DoorDash, Waze, Google Maps, Gmail, Google Calendar integrations
- Fridge scanner, meal planning, pantry management
- Family calendar with member-specific scheduling
