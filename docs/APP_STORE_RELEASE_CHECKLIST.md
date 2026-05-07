# App Store Release Checklist — LifeFlow AI

## Pre-Submission

### Code Quality
- [ ] `pnpm typecheck` passes with zero errors
- [ ] `pnpm build` completes successfully
- [ ] `pnpm lint` passes
- [ ] No console.log/console.error in production code (use pino logger)
- [ ] All API endpoints have error handling
- [ ] No hardcoded secrets or API keys

### iOS Build
- [ ] `pnpm mobile:prebuild` generates clean Xcode project
- [ ] Xcode build succeeds with zero warnings
- [ ] App runs on physical device
- [ ] App runs on iOS 16, 17, 18 simulators
- [ ] Siri App Intents registered (check Shortcuts app)
- [ ] Deep links work (`lifeflow://today`, `lifeflow://groceries`, etc.)
- [ ] Push notifications work
- [ ] Camera/photo picker works

### Siri Integration
- [ ] "Add to LifeFlow" universal intent works
- [ ] "Add [items] to groceries" works
- [ ] "What's my day" daily briefing works
- [ ] "Order [restaurant] on DoorDash" creates draft (never auto-pays)
- [ ] "Open Waze to [destination]" launches Waze
- [ ] "Set alarm for [time]" creates alarm
- [ ] "Scan my fridge" opens camera
- [ ] Siri spoken responses are concise and accurate
- [ ] Auth token persists across app restarts via App Groups
- [ ] Siri works when app is not open

### Safety & Privacy
- [ ] DoorDash orders NEVER auto-checkout (draft only)
- [ ] Email send NEVER auto-executes (draft/confirmation only)
- [ ] Deletions require 2-step confirmation
- [ ] No user data logged in production logs
- [ ] Auth tokens stored in Keychain/SecureStore (not UserDefaults for passwords)
- [ ] API requests use HTTPS only
- [ ] CORS configured for production domains only

### App Store Assets
- [ ] App icon (1024x1024 @1x) — no alpha channel
- [ ] Launch screen / splash screen
- [ ] Screenshots (6.7", 6.5", 5.5" iPhone; 12.9" iPad if universal)
- [ ] App preview video (optional but recommended)
- [ ] App description (max 4000 chars)
- [ ] Keywords (max 100 chars, comma-separated)
- [ ] Privacy policy URL
- [ ] Support URL
- [ ] Marketing URL (optional)

### App Store Connect Configuration
- [ ] App category: Productivity
- [ ] Secondary category: Lifestyle
- [ ] Age rating: 4+ (no objectionable content)
- [ ] Content rights: confirmed
- [ ] App privacy: data collection questionnaire completed

### Privacy Questionnaire Answers
| Data Type | Collected | Linked to Identity | Used for Tracking |
|-----------|-----------|-------------------|-------------------|
| Email Address | Yes | Yes | No |
| Name | Yes | Yes | No |
| User Content (notes, tasks) | Yes | Yes | No |
| Calendar Events | Yes | Yes | No |
| Location (Waze/Maps) | Yes (when in use) | No | No |
| Photos (fridge scan) | Yes | No | No |
| Diagnostics | Yes | No | No |

## Submission

1. [ ] Create App Store Connect listing
2. [ ] Upload build via EAS: `eas submit --platform ios`
3. [ ] Fill in all metadata fields
4. [ ] Submit for review
5. [ ] Respond to any App Review questions within 24 hours

## Post-Launch

- [ ] Monitor crash reports in Xcode Organizer
- [ ] Monitor App Store reviews
- [ ] Set up Sentry/error tracking
- [ ] Plan v1.1 with user feedback
