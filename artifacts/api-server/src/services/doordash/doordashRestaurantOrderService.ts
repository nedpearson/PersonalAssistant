/**
 * Restaurant order service — full multi-item, multi-modifier flow.
 * Voice / text comes in → parser extracts merchant + items + modifiers + address
 * → resolve merchant → menu match (best-effort) → save address (if new)
 * → create draft (vertical=restaurant) with items + modifiers
 * → log handoff + record history → return deep link.
 *
 * Same skeleton works for convenience / retail / pharmacy / household
 * (see thin wrappers below).
 */
import { db } from "@workspace/db";
import {
  doordashItemModifiersTable,
  doordashMerchantsTable,
  doordashOrderDraftItemsTable,
  doordashOrderDraftsTable,
} from "@workspace/db/schema";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { Source } from "@workspace/db";

import { parseOrder, type ParsedOrder, type DoorDashVertical } from "./doordashOrderParserService";
import { matchItem } from "./doordashMenuMatchService";
import { resolveMerchant } from "./doordashMerchantResolverService";
import { buildDeepLink, logHandoff } from "./doordashHandoffService";
import { recordHistory } from "./doordashOrderHistoryService";
import { scheduleNotificationSilent } from "../notifications/notificationSchedulerService";
import { recordSyncEventSilent } from "../sync/syncEventService";
import { recordObservation } from "../personalization/learnedPreferenceService";
import {
  createAddress,
  formatAddress,
  getDefaultAddress,
} from "./doordashAddressService";

const VERTICAL_FALLBACK: DoorDashVertical = "restaurant";

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Find an existing user-scoped merchant by normalized name (and optional vertical).
 * Returns null if not found. Never reaches DoorDash.
 */
async function findMerchant(userId: string, name: string, vertical: string | null) {
  const norm = normalize(name);
  if (!norm) return null;
  const rows = await db
    .select()
    .from(doordashMerchantsTable)
    .where(
      and(
        eq(doordashMerchantsTable.userId, userId),
        eq(doordashMerchantsTable.normalizedName, norm),
        isNull(doordashMerchantsTable.deletedAt),
      ),
    )
    .orderBy(asc(doordashMerchantsTable.createdAt))
    .limit(5);
  if (rows.length === 0) return null;
  if (vertical) {
    const exact = rows.find((r) => r.vertical === vertical);
    if (exact) return exact;
  }
  return rows[0];
}

async function upsertMerchant(
  userId: string,
  name: string,
  vertical: string,
  source: Source,
) {
  const found = await findMerchant(userId, name, vertical);
  if (found) return found;
  const [row] = await db
    .insert(doordashMerchantsTable)
    .values({
      userId,
      name,
      normalizedName: normalize(name),
      vertical,
      source,
    })
    .returning();
  return row;
}

export interface RestaurantOrderInput {
  userId: string;
  text?: string;
  preParsed?: Partial<ParsedOrder>;
  vertical?: DoorDashVertical;
  source?: Source;
  /** Override delivery address — explicit takes priority over parsed. */
  deliveryAddress?: string | null;
  deliveryAddressId?: string | null;
}

export interface RestaurantOrderResult {
  status: "draft";
  draftId: string;
  storeName: string | null;
  storeId: string | null;
  vertical: string;
  itemCount: number;
  matchedCount: number;
  unmatchedCount: number;
  deliveryAddress: string | null;
  deliveryAddressId: string | null;
  deepLinkUrl: string;
  spokenReply: string;
  parsed: ParsedOrder;
}

export async function createRestaurantOrderDraft(
  input: RestaurantOrderInput,
): Promise<RestaurantOrderResult> {
  const userId = input.userId;
  const source: Source = input.source ?? "siri";

  // 1) Parse (or accept pre-parsed slots).
  const parsed: ParsedOrder = input.preParsed && (input.preParsed.items?.length ?? 0) > 0
    ? {
        merchantName: input.preParsed.merchantName ?? null,
        merchantCategory: input.preParsed.merchantCategory ?? null,
        items: (input.preParsed.items ?? []).map((it) => ({
          name: it.name,
          quantity: it.quantity ?? 1,
          modifiers: (it.modifiers ?? []).map((m) =>
            typeof m === "string"
              ? { name: m, quantity: 1 }
              : { name: m.name, quantity: m.quantity ?? 1 },
          ),
          specialInstructions: it.specialInstructions ?? null,
        })),
        deliveryAddress: input.preParsed.deliveryAddress ?? null,
        deliveryTime: input.preParsed.deliveryTime ?? null,
        substitutionPolicy: input.preParsed.substitutionPolicy ?? null,
        budgetCents: input.preParsed.budgetCents ?? null,
        notes: input.preParsed.notes ?? null,
        confidence: input.preParsed.confidence ?? 0.7,
      }
    : await parseOrder(input.text ?? "");

  const vertical: DoorDashVertical =
    input.vertical ?? parsed.merchantCategory ?? VERTICAL_FALLBACK;

  // 2) Resolve merchant. Prefer named merchant; otherwise fall back to user's
  //    saved preferred store (only meaningful for grocery/pharmacy fallbacks).
  let merchantRecord: { id: string; storeId: string | null; storeName: string | null } | null = null;
  if (parsed.merchantName) {
    const m = await upsertMerchant(userId, parsed.merchantName, vertical, source);
    merchantRecord = { id: m.id, storeId: m.externalStoreId, storeName: m.name };
  }
  const resolved = await resolveMerchant(userId, parsed.merchantName, vertical);

  const finalStoreId = merchantRecord?.storeId ?? resolved.storeId;
  const finalStoreName = merchantRecord?.storeName ?? resolved.storeName ?? parsed.merchantName;
  const finalMerchantId = merchantRecord?.id ?? null;

  // 3) Resolve delivery address. Priority: explicit input → parsed text → default.
  let deliveryAddressId: string | null = input.deliveryAddressId ?? null;
  let deliveryAddressText: string | null = input.deliveryAddress ?? null;
  if (!deliveryAddressId && !deliveryAddressText) {
    if (parsed.deliveryAddress) {
      const created = await createAddress(
        userId,
        { line1: parsed.deliveryAddress, label: "Voice" },
        source,
      );
      deliveryAddressId = created.id;
      deliveryAddressText = formatAddress(created);
    } else {
      const def = await getDefaultAddress(userId);
      if (def) {
        deliveryAddressId = def.id;
        deliveryAddressText = formatAddress(def);
      }
    }
  }

  // 3.5) Learn from this draft (silent, fire-and-forget).
  //      - record alias when the spoken text doesn't match the canonical merchant
  //      - bump occurrences for usual_order:<merchant>
  if (finalStoreName) {
    const rawLower = (input.text ?? "").toLowerCase();
    const canonLower = finalStoreName.toLowerCase();
    if (rawLower && rawLower.length <= 80 && !rawLower.includes(canonLower)) {
      // Conservative: only learn aliases that appear immediately after an
      // explicit order verb (e.g. "order canes", "get me cane's"). This
      // prevents PII (names, addresses, occasions) from being silently
      // captured as merchant aliases.
      const aliasMatch = rawLower.match(
        /\b(?:order|get|grab|pick up|pickup|deliver|bring(?:\s+me)?|i\s+want)(?:\s+(?:me|some|a))?\s+([a-z][a-z'\-]{2,20}(?:\s+[a-z][a-z'\-]{2,20})?)\b/,
      );
      const alias = aliasMatch?.[1]?.trim();
      const STOPWORDS = new Set(["food", "lunch", "dinner", "breakfast", "something", "snacks", "delivery"]);
      if (alias && !canonLower.includes(alias) && !STOPWORDS.has(alias)) {
        recordObservation(userId, {
          category: "merchant_aliases",
          key: alias,
          value: { canonical: finalStoreName, vertical },
          label: `"${alias}" → ${finalStoreName}`,
          source: "inferred",
          confidence: 0.7,
          rowSource: source,
        });
      }
    }
    recordObservation(userId, {
      category: "usual_order",
      key: `merchant:${finalStoreName.toLowerCase()}`,
      value: { merchant: finalStoreName, vertical },
      label: `Frequently orders from ${finalStoreName}`,
      source: "inferred",
      confidence: 0.6,
      rowSource: source,
    });
  }

  // 4) Create draft.
  const subPolicy =
    parsed.substitutionPolicy &&
    ["best_match", "specific_only", "no_substitutions", "contact_me"].includes(parsed.substitutionPolicy)
      ? parsed.substitutionPolicy
      : "best_match";

  const [draft] = await db
    .insert(doordashOrderDraftsTable)
    .values({
      userId,
      storeId: finalStoreId ?? null,
      storeName: finalStoreName ?? null,
      merchantId: finalMerchantId,
      vertical,
      deliveryAddress: deliveryAddressText,
      deliveryAddressId,
      substitutionPolicy: subPolicy,
      handoffMode: "deeplink",
      notes: parsed.notes,
      specialInstructions: null,
      source,
    })
    .returning();

  if (draft) {
    recordSyncEventSilent({
      userId,
      objectType: "doordash_draft",
      objectId: draft.id,
      operation: "create",
      payload: {
        merchantName: finalStoreName ?? null,
        vertical,
        itemCount: parsed.items.length,
      },
      source,
    });
    scheduleNotificationSilent({
      userId,
      category: "doordash_draft",
      title: `DoorDash draft ready${finalStoreName ? `: ${finalStoreName}` : ""}`,
      body: `${parsed.items.length} item(s) — review and send.`,
      scheduledFor: new Date(),
      linkedObjectType: "doordash_draft",
      linkedObjectId: draft.id,
      deepLink: `lifeflow://doordash/drafts/${draft.id}`,
      source,
    });
    scheduleNotificationSilent({
      userId,
      category: "doordash_checkout",
      title: `Checkout reminder${finalStoreName ? `: ${finalStoreName}` : ""}`,
      body: "Your DoorDash draft is still waiting.",
      scheduledFor: new Date(Date.now() + 30 * 60 * 1000),
      linkedObjectType: "doordash_draft",
      linkedObjectId: draft.id,
      deepLink: `lifeflow://doordash/drafts/${draft.id}`,
      source,
    });
  }

  // 5) Insert items + modifiers, with menu matching.
  let matchedCount = 0;
  let unmatchedCount = 0;
  for (const it of parsed.items) {
    const match = await matchItem(userId, it.name, {
      merchantId: finalMerchantId,
      storeId: finalStoreId,
    });
    if (match.matched) matchedCount++;
    else unmatchedCount++;

    const [draftItem] = await db
      .insert(doordashOrderDraftItemsTable)
      .values({
        userId,
        draftId: draft.id,
        name: it.name,
        quantity: it.quantity,
        unit: null,
        matchedSku: match.matchedSku,
        matchedName: match.matchedName,
        matchConfidence: match.matched ? match.confidence : null,
        unmatched: match.matched ? 0 : 1,
        specialInstructions: it.specialInstructions ?? null,
        source,
      })
      .returning();

    if (it.modifiers.length > 0) {
      await db.insert(doordashItemModifiersTable).values(
        it.modifiers.map((m) => ({
          userId,
          draftItemId: draftItem.id,
          name: m.name,
          quantity: m.quantity,
          source,
        })),
      );
    }
  }

  // 6) Build deep link & log handoff & record history.
  const deepLinkUrl = buildDeepLink(finalStoreId, finalStoreName, resolved.storeUrl);
  await logHandoff({ userId, draftId: draft.id, deepLinkUrl, source: source === "web" || source === "mobile" ? source : "siri" });
  await recordHistory(
    userId,
    {
      draftId: draft.id,
      merchantName: finalStoreName,
      vertical,
      orderStatus: "handed_off",
    },
    source,
  );

  // 7) Spoken reply.
  const itemCount = parsed.items.length;
  const itemSummary =
    itemCount === 0
      ? "Built an empty draft — open DoorDash to add items."
      : `Built a ${vertical} draft at ${finalStoreName ?? "DoorDash"} with ${itemCount} item${itemCount === 1 ? "" : "s"}` +
        (unmatchedCount > 0 ? ` (${unmatchedCount} need${unmatchedCount === 1 ? "s" : ""} confirmation in app)` : "") +
        ". Tap to review and check out.";

  return {
    status: "draft",
    draftId: draft.id,
    storeName: finalStoreName ?? null,
    storeId: finalStoreId ?? null,
    vertical,
    itemCount,
    matchedCount,
    unmatchedCount,
    deliveryAddress: deliveryAddressText,
    deliveryAddressId,
    deepLinkUrl,
    spokenReply: itemSummary,
    parsed,
  };
}

/** Reorder from a saved template — never auto-checkout. */
export async function createOrderFromTemplate(
  userId: string,
  templateId: string,
  source: Source = "siri",
) {
  const { getTemplate, markTemplateUsed } = await import("./doordashReorderTemplateService");
  const tpl = await getTemplate(userId, templateId);
  if (!tpl) return null;

  const snap = (tpl.snapshot ?? {}) as {
    items?: Array<{
      name: string;
      quantity?: number;
      unit?: string | null;
      modifiers?: Array<{ name: string; quantity?: number }>;
      specialInstructions?: string | null;
    }>;
    notes?: string | null;
    substitutionPolicy?: string | null;
  };

  const result = await createRestaurantOrderDraft({
    userId,
    source,
    vertical: (tpl.vertical as DoorDashVertical) ?? "restaurant",
    preParsed: {
      merchantName: tpl.merchantName,
      merchantCategory: (tpl.vertical as DoorDashVertical) ?? "restaurant",
      items: (snap.items ?? []).map((it) => ({
        name: it.name,
        quantity: it.quantity ?? 1,
        modifiers: (it.modifiers ?? []).map((m) => ({
          name: m.name,
          quantity: m.quantity ?? 1,
        })),
        specialInstructions: it.specialInstructions ?? null,
      })),
      notes: snap.notes ?? null,
      substitutionPolicy: snap.substitutionPolicy ?? null,
    },
  });
  await markTemplateUsed(userId, templateId);
  return result;
}
