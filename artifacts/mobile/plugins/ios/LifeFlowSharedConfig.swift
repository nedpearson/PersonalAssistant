import Foundation

// MARK: - Shared configuration for LifeFlow Siri integration
// This file is injected into the Xcode project by the withLifeFlowSiri Expo config plugin.

/// Central configuration shared between the main app target and App Intents.
/// Auth tokens are stored in the shared App Group so Siri can authenticate
/// against the LifeFlow API without the app being open.
enum LifeFlowSharedConfig {

    /// The App Group identifier shared between the main app and the Siri extension.
    static let appGroupID = "group.lifeflowai.shared"

    /// The URL scheme for deep links back into the app.
    static let urlScheme = "lifeflow"

    /// UserDefaults backed by the App Group so both the RN app and native intents
    /// can read/write the same data.
    static let sharedDefaults: UserDefaults = {
        guard let defaults = UserDefaults(suiteName: appGroupID) else {
            fatalError("Unable to create UserDefaults for App Group \(appGroupID). Ensure the App Group capability is enabled in Signing & Capabilities.")
        }
        return defaults
    }()

    // MARK: - Keys

    private static let kAuthToken = "lifeflow_auth_token"
    private static let kApiBaseURL = "lifeflow_api_base_url"
    private static let kUserId = "lifeflow_user_id"
    private static let kDeviceId = "lifeflow_device_id"

    // MARK: - Auth Token

    /// The JWT auth token set by the React Native app after login.
    static var authToken: String? {
        get { sharedDefaults.string(forKey: kAuthToken) }
        set { sharedDefaults.set(newValue, forKey: kAuthToken) }
    }

    // MARK: - API Base URL

    /// The base URL for the LifeFlow API (e.g. "https://life-flow-monorepo.replit.app").
    /// Set by the RN app on launch from EXPO_PUBLIC_API_URL.
    static var apiBaseURL: String {
        get {
            sharedDefaults.string(forKey: kApiBaseURL)
                ?? "https://life-flow-monorepo.replit.app"
        }
        set { sharedDefaults.set(newValue, forKey: kApiBaseURL) }
    }

    // MARK: - User ID

    static var userId: String? {
        get { sharedDefaults.string(forKey: kUserId) }
        set { sharedDefaults.set(newValue, forKey: kUserId) }
    }

    // MARK: - Device ID

    static var deviceId: String? {
        get { sharedDefaults.string(forKey: kDeviceId) }
        set { sharedDefaults.set(newValue, forKey: kDeviceId) }
    }

    // MARK: - Convenience

    /// Returns true if the user has logged in and we have a valid auth token.
    static var isAuthenticated: Bool {
        guard let token = authToken, !token.isEmpty else { return false }
        return true
    }

    /// Builds a deep link URL for the given path (e.g. "grocery/abc-123").
    static func deepLink(path: String) -> URL? {
        let cleaned = path.hasPrefix("/") ? String(path.dropFirst()) : path
        return URL(string: "\(urlScheme)://\(cleaned)")
    }
}
