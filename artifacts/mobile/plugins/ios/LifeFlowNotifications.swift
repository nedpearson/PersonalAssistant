import Foundation
import UserNotifications

// MARK: - Local notification helpers for LifeFlow Siri intents

enum LifeFlowNotifications {

    /// Request notification authorization if not already granted.
    static func requestAuthorization() async -> Bool {
        let center = UNUserNotificationCenter.current()
        do {
            return try await center.requestAuthorization(options: [.alert, .sound, .badge])
        } catch {
            print("[LifeFlow] Notification auth error: \(error)")
            return false
        }
    }

    /// Schedule a local notification for a reminder.
    /// - Parameters:
    ///   - id: Unique identifier (use the backend reminder ID)
    ///   - title: Notification title
    ///   - body: Notification body text
    ///   - at: The date/time to fire
    ///   - deepLink: Optional deep link to open when tapped
    static func scheduleReminder(
        id: String,
        title: String,
        body: String,
        at: Date,
        deepLink: String? = nil
    ) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = body
        content.sound = .default
        content.categoryIdentifier = "LIFEFLOW_REMINDER"
        if let link = deepLink {
            content.userInfo["deepLink"] = link
        }

        let components = Calendar.current.dateComponents(
            [.year, .month, .day, .hour, .minute, .second],
            from: at
        )
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)

        let request = UNNotificationRequest(identifier: "lifeflow-reminder-\(id)", content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { error in
            if let error = error {
                print("[LifeFlow] Failed to schedule notification: \(error)")
            }
        }
    }

    /// Schedule a timer notification that fires after a duration.
    /// - Parameters:
    ///   - id: Unique identifier
    ///   - label: Timer label (e.g. "Pasta timer")
    ///   - durationSeconds: Seconds until the timer fires
    static func scheduleTimer(
        id: String,
        label: String,
        durationSeconds: Int
    ) {
        let content = UNMutableNotificationContent()
        content.title = "⏱ Timer Done"
        content.body = label.isEmpty ? "Your timer is up!" : "\(label) — timer is up!"
        content.sound = .defaultCritical
        content.categoryIdentifier = "LIFEFLOW_TIMER"
        content.interruptionLevel = .timeSensitive

        let trigger = UNTimeIntervalNotificationTrigger(
            timeInterval: TimeInterval(max(1, durationSeconds)),
            repeats: false
        )

        let request = UNNotificationRequest(identifier: "lifeflow-timer-\(id)", content: content, trigger: trigger)
        UNUserNotificationCenter.current().add(request) { error in
            if let error = error {
                print("[LifeFlow] Failed to schedule timer notification: \(error)")
            }
        }
    }

    /// Cancel a scheduled notification by its identifier.
    static func cancel(id: String) {
        UNUserNotificationCenter.current().removePendingNotificationRequests(
            withIdentifiers: [id]
        )
    }
}
