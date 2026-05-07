import Foundation
import React

/// React Native native module that bridges the JS app to the native iOS
/// Siri/App Intents infrastructure.
///
/// Responsibilities:
/// 1. Write auth tokens and API config into the shared App Group UserDefaults
///    so App Intents can authenticate against the LifeFlow API.
/// 2. Expose methods for the JS side to trigger Siri donation and
///    read Siri command results.
/// 3. Handle deep link routing when the app is opened from a Siri action.
@objc(LifeFlowBridge)
class LifeFlowBridge: NSObject {

    // MARK: - Auth Token Sharing

    /// Called by the JS app after login to store the auth token in the shared
    /// App Group UserDefaults, making it available to App Intents.
    @objc
    func setAuthToken(_ token: String) {
        LifeFlowSharedConfig.authToken = token
    }

    /// Clears the stored auth token (called on logout).
    @objc
    func clearAuthToken() {
        LifeFlowSharedConfig.authToken = nil
        LifeFlowSharedConfig.userId = nil
    }

    /// Stores the API base URL so App Intents know where to send commands.
    @objc
    func setApiBaseURL(_ url: String) {
        LifeFlowSharedConfig.apiBaseURL = url
    }

    /// Stores the user ID for connector owner verification.
    @objc
    func setUserId(_ userId: String) {
        LifeFlowSharedConfig.userId = userId
    }

    /// Stores the device ID for command audit trail.
    @objc
    func setDeviceId(_ deviceId: String) {
        LifeFlowSharedConfig.deviceId = deviceId
    }

    // MARK: - Auth State Check

    /// Returns whether the native side has a valid auth token.
    @objc
    func isAuthenticated(_ resolve: @escaping RCTPromiseResolveBlock,
                         reject: @escaping RCTPromiseRejectBlock) {
        resolve(LifeFlowSharedConfig.isAuthenticated)
    }

    // MARK: - Siri Intent Donation

    /// Donates a user activity to Siri for proactive suggestions.
    /// Call this after the user performs an action (e.g., adds groceries)
    /// so Siri learns their patterns and can suggest shortcuts.
    @objc
    func donateActivity(_ activityType: String,
                        title: String,
                        userInfo: NSDictionary) {
        let activity = NSUserActivity(activityType: "com.lifeflowai.app.\(activityType)")
        activity.title = title
        activity.isEligibleForSearch = true
        activity.isEligibleForPrediction = true
        if let info = userInfo as? [String: Any] {
            activity.userInfo = info
        }
        activity.becomeCurrent()
    }

    // MARK: - Deep Link Handling

    /// Checks if the app was launched from a Siri deep link and returns
    /// the pending deep link URL (if any).
    @objc
    func getPendingDeepLink(_ resolve: @escaping RCTPromiseResolveBlock,
                            reject: @escaping RCTPromiseRejectBlock) {
        let key = "lifeflow_pending_deep_link"
        if let link = LifeFlowSharedConfig.sharedDefaults.string(forKey: key) {
            LifeFlowSharedConfig.sharedDefaults.removeObject(forKey: key)
            resolve(link)
        } else {
            resolve(NSNull())
        }
    }

    // MARK: - Notification Permissions

    /// Request notification permissions (needed for alarms/timers/reminders).
    @objc
    func requestNotificationPermission(_ resolve: @escaping RCTPromiseResolveBlock,
                                        reject: @escaping RCTPromiseRejectBlock) {
        Task {
            let granted = await LifeFlowNotifications.requestAuthorization()
            resolve(granted)
        }
    }

    // MARK: - Calendar/Reminder Permissions

    /// Request calendar access for EventKit integration.
    @objc
    func requestCalendarAccess(_ resolve: @escaping RCTPromiseResolveBlock,
                                reject: @escaping RCTPromiseRejectBlock) {
        Task {
            let granted = await LifeFlowEventKit.requestCalendarAccess()
            resolve(granted)
        }
    }

    /// Request reminders access for EventKit integration.
    @objc
    func requestRemindersAccess(_ resolve: @escaping RCTPromiseResolveBlock,
                                 reject: @escaping RCTPromiseRejectBlock) {
        Task {
            let granted = await LifeFlowEventKit.requestRemindersAccess()
            resolve(granted)
        }
    }

    // MARK: - Module Config

    /// Required by React Native — run on main queue for UI operations.
    @objc
    static func requiresMainQueueSetup() -> Bool {
        return false
    }
}
