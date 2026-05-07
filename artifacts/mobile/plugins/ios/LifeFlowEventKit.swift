import Foundation
import EventKit

// MARK: - EventKit bridge for Calendar & Reminders integration

/// Bridges LifeFlow events/reminders to Apple's native EventKit so they appear
/// in the iOS Calendar app, Apple Watch, and Siri proactive suggestions.
enum LifeFlowEventKit {

    private static let store = EKEventStore()

    // MARK: - Authorization

    static func requestCalendarAccess() async -> Bool {
        if #available(iOS 17.0, *) {
            return (try? await store.requestFullAccessToEvents()) ?? false
        } else {
            return await withCheckedContinuation { cont in
                store.requestAccess(to: .event) { granted, _ in
                    cont.resume(returning: granted)
                }
            }
        }
    }

    static func requestRemindersAccess() async -> Bool {
        if #available(iOS 17.0, *) {
            return (try? await store.requestFullAccessToReminders()) ?? false
        } else {
            return await withCheckedContinuation { cont in
                store.requestAccess(to: .reminder) { granted, _ in
                    cont.resume(returning: granted)
                }
            }
        }
    }

    // MARK: - Calendar Events

    /// Creates a calendar event in the user's default calendar.
    /// - Returns: The EKEvent identifier if successful.
    static func createEvent(
        title: String,
        startDate: Date,
        endDate: Date,
        location: String? = nil,
        notes: String? = nil,
        allDay: Bool = false
    ) throws -> String? {
        let event = EKEvent(eventStore: store)
        event.title = title
        event.startDate = startDate
        event.endDate = endDate
        event.location = location
        event.notes = notes
        event.isAllDay = allDay
        event.calendar = store.defaultCalendarForNewEvents

        try store.save(event, span: .thisEvent)
        return event.eventIdentifier
    }

    // MARK: - Reminders

    /// Creates a reminder in the user's default reminders list.
    /// - Returns: The EKReminder identifier if successful.
    static func createReminder(
        title: String,
        dueDate: Date? = nil,
        notes: String? = nil,
        priority: Int = 0
    ) throws -> String? {
        let reminder = EKReminder(eventStore: store)
        reminder.title = title
        reminder.notes = notes
        reminder.priority = priority
        reminder.calendar = store.defaultCalendarForNewReminders()

        if let due = dueDate {
            reminder.dueDateComponents = Calendar.current.dateComponents(
                [.year, .month, .day, .hour, .minute],
                from: due
            )
            // Also set an alarm so the user gets notified
            reminder.addAlarm(EKAlarm(absoluteDate: due))
        }

        try store.save(reminder, commit: true)
        return reminder.calendarItemIdentifier
    }
}
