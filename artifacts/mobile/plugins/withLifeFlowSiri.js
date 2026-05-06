/**
 * Expo config plugin: native iOS Siri / App Intents support for LifeFlow.
 *
 * What it does at `expo prebuild`:
 *  1. Registers the `lifeflow` URL scheme in Info.plist so deep links resolve
 *     back to the app.
 *  2. Adds the `group.lifeflowai.shared` App Group entitlement so the App
 *     Intents extension and the JS app can share the auth token via
 *     UserDefaults(suiteName:).
 *  3. Copies the Swift / ObjC sources from `plugins/ios/` into
 *     `ios/<projectName>/Siri/` so they compile into the main app target.
 *  4. Adds a `NSUserActivityTypes` entry hint and `LSApplicationQueriesSchemes`
 *     for `waze` (universal-link fallback only — the app uses https://waze.com/ul
 *     so this is mostly defensive).
 *
 * After running `npx expo prebuild --platform ios`, open the generated Xcode
 * workspace and:
 *  - Confirm the Siri capability is enabled (Signing & Capabilities → +Capability → Siri).
 *  - Confirm the App Group `group.lifeflowai.shared` is selected for the app target.
 *  - Build to a device (App Intents do not work in some simulators reliably).
 */
const {
  withInfoPlist,
  withEntitlementsPlist,
  withDangerousMod,
  withXcodeProject,
} = require("expo/config-plugins");
const fs = require("fs");
const path = require("path");

const APP_GROUP = "group.lifeflowai.shared";
const URL_SCHEME = "lifeflow";
const SIRI_DIRNAME = "Siri";
const SOURCE_FILES = [
  "LifeFlowSharedConfig.swift",
  "LifeFlowAPI.swift",
  "LifeFlowNotifications.swift",
  "LifeFlowEventKit.swift",
  "LifeFlowAlarmKit.swift",
  "LifeFlowAppIntents.swift",
  "LifeFlowAppShortcuts.swift",
  "LifeFlowBridge.swift",
  "LifeFlowBridge.m",
];

function withUrlScheme(config) {
  return withInfoPlist(config, (cfg) => {
    cfg.modResults.CFBundleURLTypes = cfg.modResults.CFBundleURLTypes ?? [];
    const exists = cfg.modResults.CFBundleURLTypes.some(
      (t) => Array.isArray(t.CFBundleURLSchemes) && t.CFBundleURLSchemes.includes(URL_SCHEME),
    );
    if (!exists) {
      cfg.modResults.CFBundleURLTypes.push({
        CFBundleURLName: "ai.lifeflow.app",
        CFBundleURLSchemes: [URL_SCHEME],
      });
    }
    cfg.modResults.LSApplicationQueriesSchemes = Array.from(
      new Set([...(cfg.modResults.LSApplicationQueriesSchemes ?? []), "waze", "doordash"]),
    );
    cfg.modResults.NSUserActivityTypes = Array.from(
      new Set([...(cfg.modResults.NSUserActivityTypes ?? []), "INSendMessageIntent"]),
    );
    if (!cfg.modResults.NSRemindersUsageDescription) {
      cfg.modResults.NSRemindersUsageDescription =
        "LifeFlow mirrors your reminders into Apple Reminders so they show up on your iPhone, Apple Watch, and Mac.";
    }
    if (!cfg.modResults.NSRemindersFullAccessUsageDescription) {
      cfg.modResults.NSRemindersFullAccessUsageDescription =
        "LifeFlow mirrors your reminders into Apple Reminders so they show up on your iPhone, Apple Watch, and Mac.";
    }
    if (!cfg.modResults.NSAlarmKitUsageDescription) {
      cfg.modResults.NSAlarmKitUsageDescription =
        "LifeFlow uses AlarmKit (iOS 26+) so the alarms you set by voice ring even when the app is closed.";
    }
    return cfg;
  });
}

function withSiriEntitlements(config) {
  return withEntitlementsPlist(config, (cfg) => {
    cfg.modResults["com.apple.security.application-groups"] = Array.from(
      new Set([...(cfg.modResults["com.apple.security.application-groups"] ?? []), APP_GROUP]),
    );
    cfg.modResults["com.apple.developer.siri"] = true;
    return cfg;
  });
}

function withSiriSources(config) {
  return withDangerousMod(config, [
    "ios",
    async (cfg) => {
      const projectName = cfg.modRequest.projectName;
      const platformRoot = cfg.modRequest.platformProjectRoot; // .../ios
      const targetDir = path.join(platformRoot, projectName, SIRI_DIRNAME);
      fs.mkdirSync(targetDir, { recursive: true });

      const srcDir = path.join(__dirname, "ios");
      for (const fname of SOURCE_FILES) {
        const from = path.join(srcDir, fname);
        const to = path.join(targetDir, fname);
        fs.copyFileSync(from, to);
      }
      return cfg;
    },
  ]);
}

function withSiriXcodeRefs(config) {
  return withXcodeProject(config, (cfg) => {
    const project = cfg.modResults;
    const projectName = cfg.modRequest.projectName;
    const groupName = SIRI_DIRNAME;
    const targetUuid = project.getFirstTarget().uuid;

    // Create or fetch the PBXGroup for Siri.
    let pbxGroup = project.pbxGroupByName(groupName);
    if (!pbxGroup) {
      pbxGroup = project.addPbxGroup([], groupName, groupName).pbxGroup;
      const mainGroup = project.getFirstProject().firstProject.mainGroup;
      project.addToPbxGroup(pbxGroup, mainGroup);
    }

    for (const fname of SOURCE_FILES) {
      const filePath = `${projectName}/${SIRI_DIRNAME}/${fname}`;
      const isHeader = fname.endsWith(".h");
      const isSource = fname.endsWith(".swift") || fname.endsWith(".m") || fname.endsWith(".mm");
      const opts = { target: targetUuid };
      if (isSource) {
        project.addSourceFile(filePath, opts, pbxGroup.uuid ?? pbxGroup);
      } else if (isHeader) {
        project.addHeaderFile(filePath, opts, pbxGroup.uuid ?? pbxGroup);
      }
    }
    return cfg;
  });
}

module.exports = function withLifeFlowSiri(config) {
  config = withUrlScheme(config);
  config = withSiriEntitlements(config);
  config = withSiriSources(config);
  config = withSiriXcodeRefs(config);
  return config;
};
