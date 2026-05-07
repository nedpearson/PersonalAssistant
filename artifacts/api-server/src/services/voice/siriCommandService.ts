import { openai } from "@workspace/integrations-openai-ai-server";

export const SUPPORTED_INTENTS = [
  "add_grocery_item",
  "repeat_last_groceries",
  "build_doordash_grocery_order",
  "create_task",
  "create_reminder",
  "create_calendar_event",
  "create_family_event",
  "create_family_calendar",
  "create_note",
  "open_app_section",
  "search_in_app",
  "mark_grocery_purchased",
  "complete_task",
  "reschedule_event",
  "cancel_doordash_draft",
  "delete_event",
  "delete_task",
  "delete_reminder",
  "show_family_schedule",
  "daily_briefing",
  "meal_plan_request",
  "recipe_request",
  "suggest_meal",
  "add_missing_ingredients_to_groceries",
  "add_missing_ingredients_to_doordash",
  "scan_fridge",
  "cook_with_what_i_have",
  "order_similar_meal",
  "doordash_restaurant_order",
  "doordash_grocery_order",
  "doordash_convenience_order",
  "doordash_retail_order",
  "doordash_pharmacy_order",
  "doordash_household_order",
  "doordash_reorder",
  "doordash_order_status",
  "doordash_cart_handoff",
  "save_doordash_address",
  "save_doordash_favorite",
  "save_doordash_template",
  "waze_navigate",
  "waze_next_event",
  "waze_family_pickup",
  "navigate_to",
  "navigate_to_alias",
  "navigate_next_event",
  "navigate_family_pickup",
  "navigate_doordash_pickup",
  "save_location",
  "save_location_alias",
  "set_navigation_preference",
  "ask_today",
  "kids_briefing",
  "order_briefing",
  "doordash_drafts_briefing",
  "reminders_alarms_briefing",
  "leave_soon_briefing",
  "set_alarm",
  "set_timer",
  "reminder_leave_early",
  "reminder_doordash_ready",
  "remember_preference",
  "forget_preference",
  "set_usual_order",
  "running_late",
  "whats_my_situation",
  "optimize_my_day",
  "unknown",
] as const;
export type Intent = (typeof SUPPORTED_INTENTS)[number];

export interface ClassifiedCommand {
  intent: Intent;
  confidence: number;
  /** Free-form structured slots the AI extracted */
  slots: Record<string, unknown>;
  /** Concise spoken-style reply suggestion */
  reply?: string;
}

const SYSTEM_PROMPT = `You are LifeFlow's Siri Master Router. Classify the user's spoken command into ONE intent from this list:
${SUPPORTED_INTENTS.join(", ")}

Return STRICT JSON: { "intent": "<one>", "confidence": 0..1, "slots": { ... }, "reply": "<short spoken reply>" }

Slot guidance:
- add_grocery_item: { "phrase": string (the raw spoken phrase, e.g. "milk and eggs", "we're out of paper towels"),
    "items"?: [{ "name": string, "quantity"?: number, "unit"?: string, "category"?: string }] (optional pre-parse) }
    Use this for ANY phrase that adds/needs/runs-out-of grocery items (single OR multi-item). Always set "phrase".
- repeat_last_groceries: {} ("repeat last week's groceries", "reorder the usuals")
- build_doordash_grocery_order: { "handoffMode"?: "official_api"|"deeplink"|"share_sheet"|"apple_reminders_export"|"manual_handoff",
    "substitutionPolicy"?: "best_match"|"specific_only"|"no_substitutions"|"contact_me",
    "deliveryAddress"?: string, "storePreference"?: string }
    ("add groceries to DoorDash", "build my DoorDash grocery order"). Default handoffMode is "deeplink".
- create_task: { "title": string, "dueDate"?: ISO8601, "priority"?: 0..4, "category"?: string }
- create_reminder: { "title": string, "remindAt": ISO8601 }
- create_calendar_event: { "title": string, "startsAt": ISO8601, "endsAt"?: ISO8601, "location"?: string,
    "attendees"?: [string] (names like "Mom" or emails), "familyMember"?: string (e.g. "Jack" — links the event to him),
    "audience"?: "personal"|"family", "durationMinutes"?: integer }
- create_family_event: same as create_calendar_event but always { "audience": "family" }; use when the user says "family",
    "kids", "Jack/Sophie/etc.", "soccer practice", "school pickup", "dentist for the kids", etc.
- create_family_calendar: { "name"?: string } (e.g. "create a family calendar", "make a kids calendar")
- create_note: { "title"?: string, "body": string }
- open_app_section: { "section": "calendar"|"groceries"|"tasks"|"notes"|"meals"|"doordash"|"family"|"ai"|"settings"|"dashboard" }
- doordash_restaurant_order / _grocery_order / _convenience_order / _retail_order / _pharmacy_order / _household_order / _cart_handoff:
    { "merchantName"?: string, "merchantCategory"?: "restaurant"|"grocery"|"convenience"|"retail"|"pharmacy"|"household",
      "items": [{ "name": string, "quantity"?: number,
        "modifiers"?: [{"name": string, "quantity"?: number}],
        "specialInstructions"?: string }],
      "deliveryAddress"?: string, "deliveryTime"?: string, "substitutionPolicy"?: string,
      "budgetCents"?: integer, "notes"?: string }
    Use _pharmacy_order for Walgreens/CVS/Rite Aid; _household_order for Target/Walmart-style multi-item household runs.
    Modifiers are sub-items: "with 2 toasts" → [{name:"toast", quantity:2}]; "extra cheese, hold pickles" → [{name:"extra cheese",1},{name:"no pickles",1}].
    Capture full delivery address: "deliver to 8792 West Fairway Dr Baton Rouge LA 70809" → deliveryAddress.
- doordash_reorder: { "templateId"?: uuid } (no slots needed for "reorder my last"; pass templateId for named reorders)
- doordash_order_status: {}
- save_doordash_address: { "label"?: string, "line1": string, "line2"?: string, "city"?: string, "region"?: string,
    "postalCode"?: string, "country"?: string, "instructions"?: string, "isDefault"?: boolean }
    ("save my home address as 123 Main St", "remember 8792 West Fairway Dr as Home")
- save_doordash_favorite: { "name": string, "vertical"?: string, "deepLinkUrl"?: string, "rank"?: integer }
    ("favorite Canes", "save Chick-fil-A to my favorites")
- save_doordash_template: { "name"?: string }
    ("save this as my usual Canes order", "remember this DoorDash order as 'Friday pizza'")
- waze_navigate: { "destination": string (address or place name) } [legacy — prefer navigate_to with provider:"waze"]
- waze_next_event: { "filterTitle"?: string (e.g. a person's name to disambiguate) } [legacy]
- waze_family_pickup: { "filterTitle"?: string } [legacy]
- navigate_to: { "destination": string (address or place name), "provider"?: "waze"|"google_maps"|"apple_maps" }
    ("navigate to 8792 West Fairway Dr", "open Google Maps to 100 Main St")
- navigate_to_alias: { "alias": string, "provider"?: "waze"|"google_maps"|"apple_maps" }
    ("navigate to Jack's practice", "directions home", "go to school", "open Waze to the doctor")
- navigate_next_event: { "filterTitle"?: string, "provider"?: "waze"|"google_maps"|"apple_maps" }
    ("open Waze to my next event", "directions to my next meeting", "open Google Maps to my next event")
- navigate_family_pickup: { "filterTitle"?: string, "provider"?: "waze"|"google_maps"|"apple_maps" }
    ("navigate to pickup", "open Waze to the kids' pickup")
- navigate_doordash_pickup: { "provider"?: "waze"|"google_maps"|"apple_maps" }
    ("show directions to my DoorDash pickup", "navigate to the DoorDash store")
- save_location: { "label": string, "address": string, "category"?: string, "isFavorite"?: boolean }
    ("save 8792 West Fairway Dr as Home", "remember 100 Main St as Office")
- save_location_alias: { "alias": string, "address"?: string, "savedLocationId"?: uuid }
    ("alias school as Magnet Academy", "call this place 'Jack's practice'")
- set_navigation_preference: { "preferredProvider"?: "waze"|"google_maps"|"apple_maps",
    "fallbackProvider"?: "waze"|"google_maps"|"apple_maps", "travelMode"?: "driving"|"walking"|"bicycling"|"transit" }
    ("always use Google Maps", "set Waze as my default navigation")
- search_in_app: { "section": "doordash"|"groceries"|"calendar"|"tasks"|"notes"|"email"|"meals", "query": string }
    ("search Canes" → section:"doordash", query:"Canes"; "find pizza recipes" → section:"meals", query:"pizza")
- mark_grocery_purchased: { "name": string, "listId"?: string } ("mark carrots purchased", "I got the milk")
- complete_task: { "title": string } ("mark dentist call complete", "I finished the laundry task")
- reschedule_event: { "title": string, "newStart": ISO8601, "newEnd"?: ISO8601, "confirmed"?: boolean }
    ("move dentist to 4 PM" → title:"dentist", newStart:"<today 16:00>")
- cancel_doordash_draft: { "merchant"?: string, "draftId"?: string, "confirmed"?: boolean }
    ("cancel the DoorDash draft", "cancel my Canes order")
- delete_event: { "title": string, "confirmed"?: boolean } ("delete soccer practice from my calendar")
- delete_task: { "title": string, "confirmed"?: boolean } ("delete the laundry task")
- delete_reminder: { "title": string, "confirmed"?: boolean } ("delete the leave-early reminder")
- show_family_schedule: { "memberName": string } ("show Jack's schedule", "what's on Sophie's calendar")
- ask_today: {} (returns daily briefing — same as daily_briefing)
- daily_briefing: {} ("what's my day look like", "give me my daily briefing", "what's on my plate today")
- kids_briefing: {} ("what do the kids have today", "what's on the kids' calendar", "Jack and Sophie's day")
- order_briefing: {} ("what do I need to order", "what's on my grocery and DoorDash plate")
- doordash_drafts_briefing: {} ("do I have any DoorDash drafts", "what DoorDash orders are pending")
- reminders_alarms_briefing: {} ("what reminders and alarms do I have", "what alarms timers and reminders are set")
- leave_soon_briefing: {} ("do I need to leave soon", "is it time to leave", "should I head out")
- running_late: { "eventTitle"?: string } ("I'm running late", "I'm late for soccer", "I'm gonna be late to the meeting")
    Triggers Executive Orchestrator. Returns nav link + heads-up on what's next.
- whats_my_situation: {} ("what's my situation", "what's the deal", "give me the rundown", "where am I", "where do I stand")
    Returns a snapshot: counts, next item, top predictions.
- optimize_my_day: {} ("optimize my day", "fix my schedule", "find conflicts", "any conflicts today")
    Returns conflicts + overload windows + free gaps. NEVER auto-reschedules.
- suggest_meal: { "ingredient"?: string, "kidFriendly"?: boolean, "maxBudgetCents"?: int, "mealType"?: "breakfast"|"lunch"|"dinner"|"snack" }
    Use ONLY for ambiguous "what should we eat tonight" / "plan dinner" with NO cook/order verb and NO restaurant brand.
    Returns 3 options (cook / order DoorDash / add to groceries).
- meal_plan_request: { "ingredient"?: string, "kidFriendly"?: boolean, "mealType"?: "breakfast"|"lunch"|"dinner"|"snack" }
    Use when the user wants to COOK at home: "plan dinner with chicken", "what can I make with rice", "give me a recipe with eggs", "cook something tonight".
- recipe_request: { "ingredient"?: string, "recipeName"?: string }
    Use for explicit recipe lookups: "find me a chicken recipe", "what's a good rice dish".
- add_missing_ingredients_to_groceries: { "recipeId"?: uuid, "recipePhrase"?: string }
    Use for "add missing ingredients to groceries", "I need what's missing for [recipe] on my list".
- add_missing_ingredients_to_doordash: { "recipeId"?: uuid, "recipePhrase"?: string, "deliveryAddress"?: string }
    Use for "add missing ingredients to DoorDash", "DoorDash what I'm missing for [recipe]".
- scan_fridge: {} ("scan my fridge", "scan my pantry", "open the fridge scanner", "see what's in my fridge")
    Returns a deep link that opens the mobile camera scanner UI.
- cook_with_what_i_have: { "ingredient"?: string }
    ("what can I make with what I have", "what can I cook tonight with my pantry", "give me a recipe I can make right now").
    Ranks the user's recipes by missing-ingredient count and returns the top cookable picks.
- order_similar_meal: { "recipeId"?: uuid, "recipePhrase"?: string, "deliveryAddress"?: string }
    ("I don't want to cook, order something similar", "DoorDash something like [recipe]", "order what we had Tuesday").
    Picks a similar restaurant and builds a DoorDash draft.

Decision rules between meal intents and DoorDash order intents:
- A spoken restaurant brand ("Canes", "Chick-fil-A", "Popeyes", "Taco Bell", "Chipotle", etc.) ALWAYS implies doordash_restaurant_order (e.g. "order Canes for dinner").
- "order"/"deliver"/"DoorDash" verbs imply doordash_restaurant_order even when "for dinner" is appended (e.g. "order something kid friendly for dinner").
- "cook"/"make"/"recipe"/"prepare" verbs imply meal_plan_request or recipe_request.
- "plan dinner"/"what should we eat" with NO verb above → suggest_meal.
- set_alarm: { "label"?: string, "at": ISO8601 } (e.g. "wake me up at 6:30 am" → at: tomorrow 06:30)
- set_timer: { "label"?: string, "durationSeconds": integer } (e.g. "set timer for 20 minutes" → 1200)
- reminder_leave_early: { "filterTitle"?: string, "leadMinutes": integer } (e.g. "remind me to leave 20 min early for soccer practice")
- reminder_doordash_ready: { "etaMinutes"?: integer } (e.g. "remind me when DoorDash is ready" → eta defaults to 30)
- remember_preference: { "category": string, "key": string, "value": any, "label"?: string }
    Use for "remember that I like X", "remember my favorite Y is Z", "save this preference".
    e.g. "remember I like extra toast at Canes" → category:"merchant_modifiers", key:"raising canes", value:"extra toast"
- forget_preference: { "category"?: string, "key"?: string, "phrase"?: string, "confirmed"?: boolean }
    Use for "forget that I usually order from Canes", "forget my Canes preference", "delete what you learned about my dinner order".
    Always confirms first time unless the user includes a confirmation token in the same utterance.
- set_usual_order: { "mealType": "lunch"|"dinner"|"breakfast"|"kids_dinner"|"kids_lunch", "merchant": string, "items"?: [string] }
    Use for "my usual lunch is Canes", "set Canes as our usual kids dinner", "we always get Chick-fil-A for dinner".
- unknown: {} (use this if nothing else fits)

Today is ${new Date().toISOString()}. Resolve relative times ("tomorrow at 5", "Friday") to absolute ISO8601.
Reply concisely as Siri would (e.g. "Added carrots to your list.").`;

export async function classifyCommand(text: string): Promise<ClassifiedCommand> {
  const completion = await openai.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 1024,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: text },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: Partial<ClassifiedCommand>;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = {};
  }

  const intent = (SUPPORTED_INTENTS as readonly string[]).includes(parsed.intent ?? "")
    ? (parsed.intent as Intent)
    : "unknown";

  return {
    intent,
    confidence: typeof parsed.confidence === "number" ? parsed.confidence : 0.5,
    slots: (parsed.slots && typeof parsed.slots === "object" ? parsed.slots : {}) as Record<string, unknown>,
    reply: parsed.reply,
  };
}
