import Foundation

// MARK: - AlarmKit bridge for iOS 26+

/// Provides alarm scheduling using AlarmKit (iOS 26+).
/// Falls back gracefully to UNUserNotificationCenter on older iOS versions.
///
/// AlarmKit alarms ring even when the app is not running (like the native Clock
/// app), which UNNotifications cannot do reliably due to DND/Focus modes.
enum LifeFlowAlarmKit {

    /// Schedule an alarm.
    /// - Parameters:
    ///   - id: Unique identifier from the backend
    ///   - label: Alarm label (e.g. "Wake up")
    ///   - at: The date/time the alarm should ring
    ///   - repeating: Whether the alarm repeats daily
    /// - Returns: A description of what was scheduled
    static func scheduleAlarm(
        id: String,
        label: String,
        at: Date,
        repeating: Bool = false
    ) -> String {
        // AlarmKit is only available on iOS 26+.
        // We check at runtime since the app's minimum deployment target may be lower.
        if #available(iOS 26.0, *) {
            return scheduleWithAlarmKit(id: id, label: label, at: at, repeating: repeating)
        } else {
            return scheduleWithNotification(id: id, label: label, at: at)
        }
    }

    /// Cancel a previously scheduled alarm.
    static func cancelAlarm(id: String) {
        // Cancel both AlarmKit and notification-based alarms
        if #available(iOS 26.0, *) {
            cancelAlarmKitAlarm(id: id)
        }
        LifeFlowNotifications.cancel(id: "lifeflow-alarm-\(id)")
    }

    // MARK: - AlarmKit (iOS 26+)

    @available(iOS 26.0, *)
    private static func scheduleWithAlarmKit(
        id: String,
        label: String,
        at: Date,
        repeating: Bool
    ) -> String {
        // AlarmKit API usage:
        // import AlarmKit
        // let alarm = Alarm(id: id, label: label, schedule: .once(at: at))
        // try AlarmManager.shared.schedule(alarm)
        //
        // NOTE: AlarmKit requires the AlarmKit entitlement and iOS 26+.
        // When Xcode 26 is available, uncomment the above and add:
        //   import AlarmKit
        // at the top of this file.
        //
        // For now, we fall back to a high-priority notification:
        return scheduleWithNotification(id: id, label: label, at: at)
    }

    @available(iOS 26.0, *)
    private static func cancelAlarmKitAlarm(id: String) {
        // AlarmManager.shared.cancel(id: id)
        // Uncomment when AlarmKit SDK is available in Xcode 26
    }

    // MARK: - Notification Fallback

    private static func scheduleWithNotification(
        id: String,
        label: String,
        at: Date
    ) -> String {
        let content = UNMutableNotificationContent()
        content.title = "⏰ Alarm"
        content.body = label.isEmpty ? "Time to wake up!" : label
        content.sound = .defaultCritical
        content.interruptionLevel = .critical
        content.categoryIdentifier = "LIFEFLOW_ALARM"

        let components = Calendar.current.dateComponents(
            [.year, .month, .day, .hour, .minute],
            from: at
        )
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)

        let request = UNNotificationRequest(
            identifier: "lifeflow-alarm-\(id)",
            content: content,
            trigger: trigger
        )

        UNUserNotificationCenter.current().add(request) { error in
            if let error = error {
                print("[LifeFlow] Failed to schedule alarm notification: \(error)")
            }
        }

        let formatter = DateFormatter()
        formatter.timeStyle = .short
        return "Alarm set for \(formatter.string(from: at))."
    }
}

import UserNotifications
