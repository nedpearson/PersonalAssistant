# iOS App Store Setup — LifeFlow AI

## App Identity

| Field | Value |
|-------|-------|
| App Name | LifeFlow AI |
| Bundle Identifier | `com.lifeflowai.app` |
| URL Scheme | `lifeflow` |
| App Group | `group.lifeflowai.shared` |
| Team | Your Apple Developer Team |
| Deployment Target | iOS 16.0+ |

## Prerequisites

1. **Apple Developer Account** ($99/year) — https://developer.apple.com
2. **Xcode 16+** installed on macOS
3. **EAS CLI** — `npm install -g eas-cli`
4. **Expo Account** — `eas login`

## Step 1: Apple Developer Setup

### Create App ID
1. Go to https://developer.apple.com/account/resources/identifiers
2. Click **+** → **App IDs** → **App**
3. Description: `LifeFlow AI`
4. Bundle ID: `com.lifeflowai.app` (Explicit)
5. Enable capabilities:
   - ✅ App Groups → add `group.lifeflowai.shared`
   - ✅ Siri
   - ✅ Push Notifications
   - ✅ Associated Domains (for universal links)

### Create App Group
1. Go to Identifiers → App Groups
2. Create: `group.lifeflowai.shared`

### Create Provisioning Profile
1. Profiles → **+** → iOS App Development
2. Select App ID: `com.lifeflowai.app`
3. Select your development certificates and devices
4. Download and install in Xcode

## Step 2: iOS Permissions

The Expo config plugin (`withLifeFlowSiri.js`) automatically adds these to `Info.plist`:

| Permission | Description | When Used |
|-----------|-------------|-----------|
| `NSMicrophoneUsageDescription` | Voice commands via Siri | Siri dictation |
| `NSSpeechRecognitionUsageDescription` | Speech-to-text | Voice input |
| `NSCameraUsageDescription` | Fridge/pantry scanner | Camera AI |
| `NSPhotoLibraryUsageDescription` | Save/upload images | Photo picker |
| `NSLocationWhenInUseUsageDescription` | Navigation features | Waze/Google Maps |
| `NSRemindersUsageDescription` | Mirror to Apple Reminders | EventKit |
| `NSRemindersFullAccessUsageDescription` | Full Reminders access | iOS 17+ |
| `NSCalendarsUsageDescription` | Mirror to Apple Calendar | EventKit |
| `NSCalendarsFullAccessUsageDescription` | Full Calendar access | iOS 17+ |
| `NSAlarmKitUsageDescription` | Native alarms (iOS 26+) | AlarmKit |

## Step 3: EAS Build Configuration

Create `artifacts/mobile/eas.json`:

```json
{
  "cli": {
    "version": ">= 13.0.0",
    "appVersionSource": "remote"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "ios": {
        "simulator": true
      }
    },
    "preview": {
      "distribution": "internal",
      "ios": {
        "buildConfiguration": "Release"
      }
    },
    "production": {
      "ios": {
        "buildConfiguration": "Release",
        "autoIncrement": true
      }
    }
  },
  "submit": {
    "production": {
      "ios": {
        "appleId": "nedpearson@gmail.com",
        "ascAppId": "YOUR_APP_STORE_CONNECT_APP_ID"
      }
    }
  }
}
```

## Step 4: Build and Test

### Local Xcode Build
```bash
# Generate native project
pnpm mobile:prebuild

# Open in Xcode
cd artifacts/mobile
open ios/LifeFlowAI.xcworkspace

# In Xcode:
# 1. Select your team in Signing & Capabilities
# 2. Enable Siri capability
# 3. Enable App Groups → group.lifeflowai.shared
# 4. Build to your physical device
```

### EAS Build
```bash
cd artifacts/mobile

# Development build (with dev client)
eas build --platform ios --profile development

# Preview build (TestFlight)
eas build --platform ios --profile preview

# Production build (App Store)
eas build --platform ios --profile production
```

## Step 5: TestFlight

1. Build with `--profile preview` or `--profile production`
2. Submit to TestFlight:
   ```bash
   eas submit --platform ios --profile production
   ```
3. In App Store Connect → TestFlight → add internal/external testers
4. Testers install via TestFlight app

## Step 6: Siri Verification

After installing on a device:

1. **Check Shortcuts app** → "LifeFlow AI" should appear with all registered phrases
2. **Test voice commands**:
   - "Hey Siri, add milk to LifeFlow"
   - "Hey Siri, what's my day look like in LifeFlow"
   - "Hey Siri, order Canes on DoorDash"
3. **Verify auth**: Siri commands should work because the auth token is shared via App Groups

## App Store Submission Checklist

See `APP_STORE_RELEASE_CHECKLIST.md` for the full pre-submission checklist.
