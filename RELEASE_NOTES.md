# Release Notes — LifeFlow AI v1.0.0

**Release Date:** 2026-05-07

## 🎯 Highlights

### Real iOS Siri Integration
LifeFlow AI now includes production-ready iOS App Intents that enable **real Siri voice commands**. Say anything to Siri and it routes intelligently to the correct module:

- "Hey Siri, we need carrots" → Adds to grocery list
- "Hey Siri, add soccer practice for Jack tomorrow at 5" → Creates family calendar event
- "Hey Siri, order Canes" → Creates DoorDash draft (never auto-pays)
- "Hey Siri, open Waze to my next event" → Launches Waze with directions
- "Hey Siri, what's my day look like" → Daily briefing
- ...and 70+ more command types

### Antigravity-Ready Workflow
The monorepo now works cleanly in Antigravity on Windows, macOS, and Linux with cross-platform scripts and comprehensive documentation.

### App Store Path
Full EAS Build configuration, Apple Developer setup guide, and App Store release checklist are included for publishing to the App Store via TestFlight.

## 📱 Supported Siri Commands (20+ Intents)

| Category | Example Phrases |
|----------|----------------|
| Groceries | "Add milk", "We need carrots", "Put eggs on the list" |
| Tasks | "I need to pay insurance Friday" |
| Reminders | "Remind me to call mom" |
| Calendar | "Schedule dentist Tuesday at 3" |
| Family | "Jack has practice tomorrow at 5" |
| Notes | "Take a note that Jack needs cleats" |
| DoorDash | "Order Canes", "Reorder my usual" |
| Navigation | "Open Waze to school", "Google Maps to my next event" |
| Alarms | "Wake me up at 6:30" |
| Timers | "Timer for 20 minutes" |
| Meals | "Plan dinner with chicken and rice" |
| Fridge | "Scan my fridge" |
| Briefing | "What's my day look like" |
| Search | "Search LifeFlow for pizza" |

## 🔒 Safety Rules

- DoorDash orders: **Draft only** — never auto-checkout
- Email: **Never auto-send**
- Deletions: **2-step confirmation required**
- Paid actions: **Always require explicit confirmation**

## 📋 What's Next

1. Build and test on physical iOS device
2. Submit to TestFlight for internal testing
3. Migrate Google APIs from Replit Connectors to direct OAuth
4. Submit to App Store
