import AppIntents
import Foundation

// MARK: - LifeFlow AI App Intents for Siri
// Each intent maps to a backend command via POST /api/commands/execute.
// The AI classifier on the server handles natural language understanding;
// these intents primarily provide Siri phrase triggers and structured parameters.

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Universal "Add to LifeFlow" Intent
// ═══════════════════════════════════════════════════════════════════════════════

/// The universal catch-all intent. The user says anything and the backend
/// AI classifier decides which module to route it to.
struct AddToLifeFlowIntent: AppIntent {
    static var title: LocalizedStringResource = "Add to LifeFlow"
    static var description = IntentDescription("Send any command to LifeFlow AI")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Command")
    var command: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(text: command, source: "siri_universal")
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            // Best-effort open the deep link
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Grocery Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddGroceryIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Groceries"
    static var description = IntentDescription("Add items to your grocery list")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Items")
    var items: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "add \(items) to groceries",
            source: "siri_add_grocery"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Task Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Task"
    static var description = IntentDescription("Create a new task in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Task")
    var task: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: task,
            source: "siri_add_task"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Reminder Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddReminderIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Reminder"
    static var description = IntentDescription("Create a reminder in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Reminder")
    var reminder: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "remind me to \(reminder)",
            source: "siri_add_reminder"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Calendar Event Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddCalendarEventIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Calendar Event"
    static var description = IntentDescription("Create a calendar event in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Event")
    var event: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: event,
            source: "siri_add_calendar_event"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Family Event Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddFamilyEventIntent: AppIntent {
    static var title: LocalizedStringResource = "Add Family Event"
    static var description = IntentDescription("Create a family calendar event")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Event")
    var event: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: event,
            source: "siri_add_family_event"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Note Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AddNoteIntent: AppIntent {
    static var title: LocalizedStringResource = "Take a Note"
    static var description = IntentDescription("Save a note in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Note")
    var note: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "take a note that \(note)",
            source: "siri_add_note"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Daily Briefing Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct AskTodayIntent: AppIntent {
    static var title: LocalizedStringResource = "What's My Day"
    static var description = IntentDescription("Get your daily briefing from LifeFlow")
    static var openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "what's my day look like",
            source: "siri_ask_today"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Search Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct SearchLifeFlowIntent: AppIntent {
    static var title: LocalizedStringResource = "Search LifeFlow"
    static var description = IntentDescription("Search across LifeFlow")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Query")
    var query: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "search for \(query)",
            source: "siri_search"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Open Section Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct OpenLifeFlowSectionIntent: AppIntent {
    static var title: LocalizedStringResource = "Open LifeFlow Section"
    static var description = IntentDescription("Open a specific section of LifeFlow")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Section")
    var section: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "open \(section)",
            source: "siri_open_section"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - DoorDash Order Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct DoorDashOrderIntent: AppIntent {
    static var title: LocalizedStringResource = "Order on DoorDash"
    static var description = IntentDescription("Create a DoorDash order draft via LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Order")
    var order: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "order \(order)",
            source: "siri_doordash_order"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - DoorDash Reorder Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct DoorDashReorderIntent: AppIntent {
    static var title: LocalizedStringResource = "Reorder on DoorDash"
    static var description = IntentDescription("Reorder a favorite from DoorDash")
    static var openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "reorder my usual",
            source: "siri_doordash_reorder"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Waze Navigation Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct WazeNavigateIntent: AppIntent {
    static var title: LocalizedStringResource = "Navigate with Waze"
    static var description = IntentDescription("Open Waze navigation via LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Destination")
    var destination: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "open Waze to \(destination)",
            source: "siri_waze_navigate"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Google Maps Navigation Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct GoogleMapsNavigateIntent: AppIntent {
    static var title: LocalizedStringResource = "Navigate with Google Maps"
    static var description = IntentDescription("Open Google Maps navigation via LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Destination")
    var destination: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "open Google Maps to \(destination)",
            source: "siri_google_maps_navigate"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Navigate to Next Event Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct NavigateNextEventIntent: AppIntent {
    static var title: LocalizedStringResource = "Navigate to Next Event"
    static var description = IntentDescription("Get directions to your next calendar event")
    static var openAppWhenRun: Bool = false

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "navigate to my next event",
            source: "siri_navigate_next_event"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Set Alarm Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct SetLifeFlowAlarmIntent: AppIntent {
    static var title: LocalizedStringResource = "Set Alarm"
    static var description = IntentDescription("Set an alarm in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Time")
    var time: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "set alarm for \(time)",
            source: "siri_set_alarm"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Set Timer Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct SetLifeFlowTimerIntent: AppIntent {
    static var title: LocalizedStringResource = "Set Timer"
    static var description = IntentDescription("Set a timer in LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Duration")
    var duration: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "set timer for \(duration)",
            source: "siri_set_timer"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Meal Planning Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct PlanMealIntent: AppIntent {
    static var title: LocalizedStringResource = "Plan a Meal"
    static var description = IntentDescription("Get meal suggestions from LifeFlow")
    static var openAppWhenRun: Bool = false

    @Parameter(title: "Details")
    var details: String

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "plan \(details)",
            source: "siri_plan_meal"
        )
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - Fridge Scanner Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct ScanFridgeIntent: AppIntent {
    static var title: LocalizedStringResource = "Scan My Fridge"
    static var description = IntentDescription("Open the fridge scanner in LifeFlow")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "scan my fridge",
            source: "siri_scan_fridge"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}

// ═══════════════════════════════════════════════════════════════════════════════
// MARK: - DoorDash Open Draft Intent
// ═══════════════════════════════════════════════════════════════════════════════

struct DoorDashOpenDraftIntent: AppIntent {
    static var title: LocalizedStringResource = "Open DoorDash Draft"
    static var description = IntentDescription("Open a pending DoorDash order draft")
    static var openAppWhenRun: Bool = true

    func perform() async throws -> some IntentResult & ProvidesDialog {
        let response = try await LifeFlowAPI.executeCommand(
            text: "open my DoorDash draft",
            source: "siri_doordash_open_draft"
        )
        if let deepLink = response.deepLink, let url = URL(string: deepLink) {
            await MainActor.run { UIApplication.shared.open(url) }
        }
        return .result(dialog: "\(response.spokenReply)")
    }
}
