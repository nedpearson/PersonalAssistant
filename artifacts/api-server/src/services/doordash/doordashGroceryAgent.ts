/**
 * DoorDash Grocery Agent — builds a draft DoorDash grocery order from the
 * user's pending grocery items (default list) and the chosen handoff mode.
 *
 * Handoff modes:
 *   - official_api          → returns "not_configured" (no DoorDash partner API yet)
 *   - deeplink              → opens doordash.com/store/<preferred> in app/browser
 *   - share_sheet           → returns plain text the client opens in iOS share sheet
 *   - apple_reminders_export → returns text the client writes into Apple Reminders
 *   - manual_handoff        → returns text + opens DoorDash homepage; user types
 *
 * Rules:
 *   - Always creates a DRAFT, never auto-checkout / auto-pay.
 *   - Logs to doordash_handoff_logs.
 *   - No scraping of DoorDash internals; uses public store pages only.
 */
import { db } from "@workspace/db";
import {
  doordashOrderDraftsTable,
  doordashOrderDraftItemsTable,
  doordashStorePreferencesTable,
  doordashHandoffLogsTable,
} from "@workspace/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import * as grocery from "../groceryService";
import { resolveMerchant } from "./doordashMerchantResolverService";
import { buildDeepLink } from "./doordashHandoffService";

export type HandoffMode =
  | "official_api"
  | "deeplink"
  | "share_sheet"
  | "apple_reminders_export"
  | "manual_handoff";

export const HANDOFF_MODES: HandoffMode[] = [
  "official_api",
  "deeplink",
  "share_sheet",
  "apple_reminders_export",
  "manual_handoff",
];

export type SubstitutionPolicy = "best_match" | "specific_only" | "no_substitutions" | "contact_me";

export interface BuildGroceryDraftInput {
  userId: string;
  /** Optional explicit items; if omitted we read pending items from the default list. */
  items?: Array<{ name: string; quantity?: number; unit?: string | null; groceryItemId?: string }>;
  storePreference?: string | null;
  storeId?: string | null;
  deliveryAddress?: string | null;
  substitutionPolicy?: SubstitutionPolicy;
  handoffMode?: HandoffMode;
  notes?: string | null;
  source?: "siri" | "web" | "mobile";
  /**
   * Names of learned pantry staples that were silently filtered out before
   * this draft was built (only set by meal-plan flows). Persisted on the draft
   * so the draft detail UI can show a "you usually have this — skipped: …"
   * hint long after the original toast/Alert is gone.
   */
  skippedStaples?: string[];
}

export interface GroceryDraftResult {
  status: "draft" | "not_configured";
  draftId?: string;
  storeName: string | null;
  storeId: string | null;
  itemCount: number;
  handoffMode: HandoffMode;
  deepLinkUrl?: string;
  shareText?: string;
  spokenReply: string;
}

function buildShareText(
  storeName: string | null,
  items: Array<{ name: string; quantity: number; unit?: string | null }>,
  substitutionPolicy: SubstitutionPolicy,
  deliveryAddress?: string | null,
): string {
  const lines = [
    storeName ? `DoorDash grocery order — ${storeName}` : "DoorDash grocery order",
    "",
    ...items.map((i) => `• ${i.quantity}${i.unit ? ` ${i.unit}` : ""} ${i.name}`),
    "",
    `Substitutions: ${substitutionPolicy.replace(/_/g, " ")}`,
  ];
  if (deliveryAddress) lines.push(`Deliver to: ${deliveryAddress}`);
  return lines.join("\n");
}

async function getPendingFromDefaultList(userId: string) {
  const list = await grocery.getOrCreateDefaultList(userId);
  const items = await grocery.listGroceryItems(userId, { listId: list.id, purchased: false });
  return items;
}

async function getPreferredGroceryStore(userId: string, storePreference?: string | null) {
  const rows = await db
    .select()
    .from(doordashStorePreferencesTable)
    .where(
      and(
        eq(doordashStorePreferencesTable.userId, userId),
        eq(doordashStorePreferencesTable.category, "grocery"),
        isNull(doordashStorePreferencesTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashStorePreferencesTable.rank));

  if (storePreference) {
    const match = rows.find(
      (r) => r.storeName?.toLowerCase() === storePreference.toLowerCase(),
    );
    if (match) return { storeId: match.storeId, storeName: match.storeName ?? storePreference };
  }
  if (rows[0]) return { storeId: rows[0].storeId, storeName: rows[0].storeName };
  return { storeId: null, storeName: storePreference ?? null };
}

export async function buildDoorDashGroceryDraft(
  input: BuildGroceryDraftInput,
): Promise<GroceryDraftResult> {
  const handoffMode: HandoffMode = input.handoffMode ?? "deeplink";
  const substitutionPolicy: SubstitutionPolicy = input.substitutionPolicy ?? "best_match";

  // Source items: explicit input or pending items in the default list.
  let normalizedItems: Array<{ name: string; quantity: number; unit?: string | null; groceryItemId?: string }>;
  if (input.items && input.items.length) {
    normalizedItems = input.items.map((i) => ({
      name: i.name,
      quantity: i.quantity ?? 1,
      unit: i.unit ?? null,
      groceryItemId: i.groceryItemId,
    }));
  } else {
    const pending = await getPendingFromDefaultList(input.userId);
    normalizedItems = pending.map((p) => ({
      name: p.name,
      quantity: p.quantity ?? 1,
      unit: p.unit ?? null,
      groceryItemId: p.id,
    }));
  }

  if (normalizedItems.length === 0) {
    return {
      status: "draft",
      storeName: null,
      storeId: null,
      itemCount: 0,
      handoffMode,
      spokenReply: "Your grocery list is empty — add items first, then I'll build a DoorDash order.",
    };
  }

  // Official-API mode is intentionally not wired (no partner credentials).
  if (handoffMode === "official_api") {
    return {
      status: "not_configured",
      storeName: null,
      storeId: input.storeId ?? null,
      itemCount: normalizedItems.length,
      handoffMode,
      spokenReply: "DoorDash official API isn't configured. Try deeplink or share-sheet mode.",
    };
  }

  // Resolve preferred grocery store.
  const preferred = input.storeId
    ? { storeId: input.storeId, storeName: input.storePreference ?? null }
    : await getPreferredGroceryStore(input.userId, input.storePreference);
  const merchant =
    preferred.storeId || preferred.storeName
      ? { storeId: preferred.storeId, storeName: preferred.storeName, storeUrl: null as string | null }
      : await resolveMerchant(input.userId, null, "grocery");

  // Insert draft (with substitution policy + delivery address + handoff mode).
  const composedNotes = [
    input.notes,
    input.deliveryAddress ? `Deliver to: ${input.deliveryAddress}` : null,
  ]
    .filter(Boolean)
    .join(" | ") || null;

  const [draft] = await db
    .insert(doordashOrderDraftsTable)
    .values({
      userId: input.userId,
      storeId: merchant.storeId ?? null,
      storeName: merchant.storeName ?? null,
      notes: composedNotes,
      deliveryAddress: input.deliveryAddress ?? null,
      substitutionPolicy,
      handoffMode,
      source: input.source ?? "siri",
      skippedStaples:
        input.skippedStaples && input.skippedStaples.length > 0
          ? input.skippedStaples
          : null,
    })
    .returning();

  if (normalizedItems.length > 0) {
    await db.insert(doordashOrderDraftItemsTable).values(
      normalizedItems.map((it) => ({
        userId: input.userId,
        draftId: draft.id,
        name: it.name,
        quantity: it.quantity,
        unit: it.unit ?? null,
        groceryItemId: it.groceryItemId,
        source: input.source ?? "siri",
      })),
    );
  }

  // Build the artifact for the chosen handoff mode.
  const deepLinkUrl = buildDeepLink(
    merchant.storeId,
    merchant.storeName,
    "storeUrl" in merchant ? merchant.storeUrl : null,
  );
  const shareText = buildShareText(
    merchant.storeName ?? null,
    normalizedItems,
    substitutionPolicy,
    input.deliveryAddress ?? null,
  );

  await db.insert(doordashHandoffLogsTable).values({
    userId: input.userId,
    draftId: draft.id,
    handoffMode,
    deepLinkUrl: handoffMode === "deeplink" || handoffMode === "manual_handoff" ? deepLinkUrl : null,
    response: handoffMode === "share_sheet" || handoffMode === "apple_reminders_export" ? shareText : null,
    succeeded: 1,
    source: input.source ?? "siri",
  });

  let spokenReply: string;
  switch (handoffMode) {
    case "deeplink":
      spokenReply = `Built a draft with ${normalizedItems.length} item${normalizedItems.length === 1 ? "" : "s"}${merchant.storeName ? ` from ${merchant.storeName}` : ""}. Tap to review in DoorDash.`;
      break;
    case "share_sheet":
      spokenReply = `Ready to share — ${normalizedItems.length} item${normalizedItems.length === 1 ? "" : "s"} for DoorDash.`;
      break;
    case "apple_reminders_export":
      spokenReply = `Exporting ${normalizedItems.length} item${normalizedItems.length === 1 ? "" : "s"} to Apple Reminders.`;
      break;
    case "manual_handoff":
    default:
      spokenReply = `Draft saved. Open DoorDash and copy from your list.`;
      break;
  }

  return {
    status: "draft",
    draftId: draft.id,
    storeName: merchant.storeName ?? null,
    storeId: merchant.storeId ?? null,
    itemCount: normalizedItems.length,
    handoffMode,
    deepLinkUrl: handoffMode === "deeplink" || handoffMode === "manual_handoff" ? deepLinkUrl : undefined,
    shareText: handoffMode === "share_sheet" || handoffMode === "apple_reminders_export" ? shareText : undefined,
    spokenReply,
  };
}
