import AppIntents

// MARK: - AppShortcutsProvider — Siri phrase catalog for LifeFlow

/// Registers all Siri phrase triggers with the system. When a user says any of
/// these phrases, iOS routes directly to the corresponding AppIntent without
/// requiring the user to create a Shortcut first.
///
/// After building to a device, these phrases are automatically available via
/// "Hey Siri" and searchable in the Shortcuts app under "LifeFlow AI".
struct LifeFlowAppShortcuts: AppShortcutsProvider {

    static var appShortcuts: [AppShortcut] {
        // ── Universal ─────────────────────────────────────────────────────
        AppShortcut(
            intent: AddToLifeFlowIntent(),
            phrases: [
                "Add \(\.$command) to \(.applicationName)",
                "Tell \(.applicationName) \(\.$command)",
                "\(.applicationName) \(\.$command)",
            ],
            shortTitle: "Add to LifeFlow",
            systemImageName: "plus.circle.fill"
        )

        // ── Groceries ─────────────────────────────────────────────────────
        AppShortcut(
            intent: AddGroceryIntent(),
            phrases: [
                "Add \(\.$items) to my grocery list in \(.applicationName)",
                "We need \(\.$items)",
                "Put \(\.$items) on the list",
                "Add \(\.$items) to groceries",
                "We're out of \(\.$items)",
            ],
            shortTitle: "Add Groceries",
            systemImageName: "cart.fill"
        )

        // ── Tasks ─────────────────────────────────────────────────────────
        AppShortcut(
            intent: AddTaskIntent(),
            phrases: [
                "Add task \(\.$task) in \(.applicationName)",
                "Create a task to \(\.$task)",
                "I need to \(\.$task)",
            ],
            shortTitle: "Add Task",
            systemImageName: "checkmark.circle.fill"
        )

        // ── Reminders ─────────────────────────────────────────────────────
        AppShortcut(
            intent: AddReminderIntent(),
            phrases: [
                "Remind me to \(\.$reminder) in \(.applicationName)",
                "Set a reminder to \(\.$reminder)",
            ],
            shortTitle: "Add Reminder",
            systemImageName: "bell.fill"
        )

        // ── Calendar Events ───────────────────────────────────────────────
        AppShortcut(
            intent: AddCalendarEventIntent(),
            phrases: [
                "Add \(\.$event) to my calendar in \(.applicationName)",
                "Schedule \(\.$event) in \(.applicationName)",
                "Create event \(\.$event)",
            ],
            shortTitle: "Add Calendar Event",
            systemImageName: "calendar.badge.plus"
        )

        // ── Family Events ─────────────────────────────────────────────────
        AppShortcut(
            intent: AddFamilyEventIntent(),
            phrases: [
                "Add family event \(\.$event) in \(.applicationName)",
                "Add \(\.$event) to the family calendar",
            ],
            shortTitle: "Add Family Event",
            systemImageName: "person.3.fill"
        )

        // ── Notes ─────────────────────────────────────────────────────────
        AppShortcut(
            intent: AddNoteIntent(),
            phrases: [
                "Take a note \(\.$note) in \(.applicationName)",
                "Note that \(\.$note)",
                "Save a note \(\.$note)",
            ],
            shortTitle: "Take a Note",
            systemImageName: "note.text"
        )

        // ── Daily Briefing ────────────────────────────────────────────────
        AppShortcut(
            intent: AskTodayIntent(),
            phrases: [
                "What's my day look like in \(.applicationName)",
                "What's on my plate today",
                "Give me my daily briefing",
                "What's my day in \(.applicationName)",
            ],
            shortTitle: "What's My Day",
            systemImageName: "sun.max.fill"
        )

        // ── Search ────────────────────────────────────────────────────────
        AppShortcut(
            intent: SearchLifeFlowIntent(),
            phrases: [
                "Search \(.applicationName) for \(\.$query)",
                "Find \(\.$query) in \(.applicationName)",
            ],
            shortTitle: "Search LifeFlow",
            systemImageName: "magnifyingglass"
        )

        // ── Open Section ──────────────────────────────────────────────────
        AppShortcut(
            intent: OpenLifeFlowSectionIntent(),
            phrases: [
                "Open \(\.$section) in \(.applicationName)",
                "Show my \(\.$section)",
                "Go to \(\.$section) in \(.applicationName)",
            ],
            shortTitle: "Open Section",
            systemImageName: "square.grid.2x2.fill"
        )

        // ── DoorDash Order ────────────────────────────────────────────────
        AppShortcut(
            intent: DoorDashOrderIntent(),
            phrases: [
                "Order \(\.$order) on DoorDash",
                "Order \(\.$order) for delivery",
                "DoorDash \(\.$order)",
            ],
            shortTitle: "DoorDash Order",
            systemImageName: "bag.fill"
        )

        // ── DoorDash Reorder ──────────────────────────────────────────────
        AppShortcut(
            intent: DoorDashReorderIntent(),
            phrases: [
                "Reorder my usual in \(.applicationName)",
                "Reorder my last DoorDash",
                "Order my usual lunch",
            ],
            shortTitle: "DoorDash Reorder",
            systemImageName: "arrow.counterclockwise.circle.fill"
        )

        // ── Waze Navigation ──────────────────────────────────────────────
        AppShortcut(
            intent: WazeNavigateIntent(),
            phrases: [
                "Open Waze to \(\.$destination)",
                "Navigate to \(\.$destination) with Waze",
                "Waze to \(\.$destination)",
            ],
            shortTitle: "Waze Navigate",
            systemImageName: "location.fill"
        )

        // ── Google Maps Navigation ────────────────────────────────────────
        AppShortcut(
            intent: GoogleMapsNavigateIntent(),
            phrases: [
                "Open Google Maps to \(\.$destination)",
                "Navigate to \(\.$destination) with Google Maps",
                "Google Maps to \(\.$destination)",
            ],
            shortTitle: "Google Maps Navigate",
            systemImageName: "map.fill"
        )

        // ── Navigate Next Event ───────────────────────────────────────────
        AppShortcut(
            intent: NavigateNextEventIntent(),
            phrases: [
                "Navigate to my next event in \(.applicationName)",
                "Directions to my next meeting",
                "Open maps to my next event",
            ],
            shortTitle: "Navigate to Next Event",
            systemImageName: "arrow.triangle.turn.up.right.circle.fill"
        )

        // ── Set Alarm ─────────────────────────────────────────────────────
        AppShortcut(
            intent: SetLifeFlowAlarmIntent(),
            phrases: [
                "Set alarm for \(\.$time) in \(.applicationName)",
                "Wake me up at \(\.$time)",
                "Alarm at \(\.$time)",
            ],
            shortTitle: "Set Alarm",
            systemImageName: "alarm.fill"
        )

        // ── Set Timer ─────────────────────────────────────────────────────
        AppShortcut(
            intent: SetLifeFlowTimerIntent(),
            phrases: [
                "Set timer for \(\.$duration) in \(.applicationName)",
                "Timer for \(\.$duration)",
                "\(\.$duration) timer",
            ],
            shortTitle: "Set Timer",
            systemImageName: "timer"
        )

        // ── Plan Meal ─────────────────────────────────────────────────────
        AppShortcut(
            intent: PlanMealIntent(),
            phrases: [
                "Plan \(\.$details) in \(.applicationName)",
                "What should we eat for \(\.$details)",
                "Suggest \(\.$details) recipes",
            ],
            shortTitle: "Plan a Meal",
            systemImageName: "fork.knife"
        )

        // ── Scan Fridge ───────────────────────────────────────────────────
        AppShortcut(
            intent: ScanFridgeIntent(),
            phrases: [
                "Scan my fridge in \(.applicationName)",
                "What's in my fridge",
                "Open the fridge scanner",
            ],
            shortTitle: "Scan Fridge",
            systemImageName: "camera.viewfinder"
        )
    }
}
