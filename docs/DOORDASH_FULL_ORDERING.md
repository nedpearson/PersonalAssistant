# DoorDash Full Ordering

LifeFlow AI supports the full DoorDash catalog: **restaurants, groceries, convenience, retail, pharmacy, household**. The model is the same across all six verticals — there is **one** order pipeline (`doordashRestaurantOrderService.createRestaurantOrderDraft`) that takes a `vertical` discriminator.

> See [`docs/DOORDASH_SAFETY.md`](DOORDASH_SAFETY.md) for the absolute rules: **drafts only, no auto-payment, no fake ordering, allowlisted deep links.**

## Verticals

| Vertical | DoorDash UI |
|---|---|
| `restaurant` | DoorDash for restaurants |
| `grocery` | DashMart / partner grocers |
| `convenience` | Convenience stores |
| `retail` | Retail (Best Buy, etc. where DoorDash partners) |
| `pharmacy` | Pharmacy delivery (CVS, Walgreens) |
| `household` | Catch-all for any other DoorDash-listed store |

## Tables

`lib/db/src/schema/doordash.ts` — 7 tables:

- `doordash_merchants` — cached merchant catalog (id, name, vertical, brand canonicalization).
- `doordash_menu_items` — cached items per merchant.
- `doordash_item_modifiers` — per-item options (size, sauce, etc.).
- `doordash_delivery_addresses` — saved addresses. `isDefault` is `int` (0/1, not boolean). Setting `isDefault=true` auto-demotes the prior default in a single transaction.
- `doordash_reorder_templates` — saved orders. `snapshot` is JSONB.
- `doordash_favorite_merchants`.
- `doordash_order_history` — delivered orders (best-effort, since we never see the actual checkout).

## Services

`artifacts/api-server/src/services/doordash/`:

- `doordashOrderParserService` — gpt-5.4 LLM that extracts `{ merchantName, vertical, items[], modifiers[], deliveryAddress }` from voice text. **Brand canonicalization** lives here ("Canes" → "Raising Cane's", "Mickey D's" → "McDonald's").
- `doordashMenuMatchService` — cache-only menu matcher. `MIN_MATCH_CONFIDENCE = 0.6`. Items below threshold persist with `unmatched=1` so the user can fix them in the draft UI.
- `doordashAddressService` — CRUD for saved addresses.
- `doordashFavoriteMerchantService` — favorites.
- `doordashReorderTemplateService.createTemplateFromLatestDraft` — turns the latest active draft into a reusable template.
- `doordashOrderHistoryService` — manual logging only (no real callback from DoorDash).
- `doordashRestaurantOrderService.createRestaurantOrderDraft` — the **single pipeline**. Pass `vertical` to override the parser's guess.
- `doordashHandoffService.buildDeepLink` — produces the final `https://www.doordash.com/...` URL. Allowlisted to `doordash.com`.
- `doordashGroceryAgent.buildDoorDashGroceryDraft` — grocery-specific entry point used by meal-planning when missing ingredients are detected.

## Voice intents

| Intent | Action |
|---|---|
| `doordash_restaurant_order` | Parses + creates a `restaurant` draft |
| `doordash_grocery_order` | Same pipeline with `vertical="grocery"` |
| `doordash_convenience_order` / `_retail_order` / `_pharmacy_order` / `_household_order` | Same pipeline, different vertical |
| `doordash_reorder` | Picks last matching reorder template, builds draft |
| `cancel_doordash_draft` | Always confirms; cancels active draft (or latest active if no merchant given) |
| `save_doordash_address` / `save_doordash_favorite` / `save_doordash_template` | Persistence helpers |

## Draft pipeline (single flow)

```
Voice text or web form
   │
   ▼
doordashOrderParserService.parse(text)
   ├─ vertical (overridable)
   ├─ merchantName  (canonicalized)
   ├─ items + modifiers
   └─ deliveryAddress (resolved against doordash_delivery_addresses)
   │
   ▼
doordashMenuMatchService.match(merchant, items)
   ├─ confidence ≥ 0.6 → menu_item_id
   └─ confidence < 0.6 → unmatched=1
   │
   ▼
INSERT INTO doordash_drafts (...)  ← ALWAYS inserts a draft, even with 0 items
   │
   ▼
notificationSchedulerService.scheduleNotification(doordash_draft)   ← immediate
notificationSchedulerService.scheduleNotification(doordash_checkout) ← +30min
recordSyncEventSilent({source: "siri" | "web" | ...})
   │
   ▼
Return { draftId, deepLink: doordashHandoffService.buildDeepLink(...) }
```

The deep link opens the DoorDash app/site **pre-filled with the merchant + items**. The user reviews, sees the price, and taps Checkout themselves. We never store payment information.

## Address handling

- Voice text "to home" / "to mom's" / "to office" resolves against `doordash_delivery_addresses` by label.
- Free-form addresses are passed through; DoorDash will geocode them on its side.
- The default address is `isDefault=1` and is selected automatically when no address phrase is present.

## Reorder

`doordash_reorder` picks the latest matching `doordash_reorder_template` for the merchant phrase and runs the same pipeline with the saved `snapshot.items`. If no template matches, falls back to "the last successful draft for this merchant" via `doordash_order_history`.

## Grocery handoff modes

`doordashGroceryAgent.buildDoorDashGroceryDraft` builds a draft in **5 modes**:

| Mode | When |
|---|---|
| `official_api` | If we ever wire DoorDash's first-party API. **Today always returns `not_configured`.** |
| `deeplink` | Default. Open DashMart pre-filled. |
| `share_sheet` | Mobile only. iOS share sheet to DoorDash. |
| `apple_reminders_export` | Mobile only. Export the list to Apple Reminders. |
| `manual_handoff` | Web fallback. Render the list with copy buttons. |

The grocery draft is **always inserted** even if 0 items resolve — callers must check `itemCount > 0` before showing the user a checkout link.

## Confidence + safety

- `cancel_doordash_draft` always confirms first time. If no merchant given, picks the latest active draft.
- `delete_event/task/reminder` and `cancel_doordash_draft` detection: `slots.confirmed === true` OR text matching `/\b(yes|confirm|do it|go ahead|delete it|cancel it)\b/i` (intentionally narrow).
- Fuzzy resolvers cap at 5 candidates; auto-execute only on exactly one row OR an exact lowercase match.

## Personalization

Per-Phase 18, the draft creator silently calls `recordObservation`:

- Always: `usual_order:merchant:<canonName>`.
- Conditionally (text ≤80 chars + matches an order verb): `merchant_aliases`.

The verb-anchored regex prevents PII (names, addresses, occasion phrases) from being captured as merchant aliases.

## Open work

- **Real DoorDash API**: when their first-party ordering API becomes available, swap `doordashHandoffService.buildDeepLink` for a real call. The pipeline above does not change.
- **Order history callback**: today `doordash_order_history` is populated only when the user manually marks a draft "delivered." A Drive Away callback URL is in design.
