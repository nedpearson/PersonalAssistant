/**
 * Voice agent that ties parser → merchant resolver → cart draft → handoff.
 * Used when a Siri command is classified as one of the doordash_* intents.
 */
import { parseOrder, type ParsedOrder } from "./doordashOrderParserService";
import { resolveMerchant } from "./doordashMerchantResolverService";
import { createCartDraft, getDraftWithItems, getLatestDraft } from "./doordashCartDraftService";
import { buildDeepLink, logHandoff } from "./doordashHandoffService";

export interface DoorDashVoiceResult {
  draftId: string;
  deepLinkUrl: string;
  storeName: string | null;
  itemCount: number;
  parsed: ParsedOrder;
}

export async function executeDoorDashVoiceOrder(
  userId: string,
  rawText: string,
  preParsed?: Partial<ParsedOrder>,
): Promise<DoorDashVoiceResult> {
  // 1) Parse natural language → structured order. If the master classifier
  //    already produced rich slots we use them as a head start.
  const parsed: ParsedOrder = preParsed && preParsed.items && preParsed.items.length > 0
    ? {
        merchantName: preParsed.merchantName ?? null,
        merchantCategory: preParsed.merchantCategory ?? null,
        items: preParsed.items.map((it) => ({
          name: it.name,
          quantity: it.quantity ?? 1,
          modifiers: it.modifiers ?? [],
          specialInstructions: it.specialInstructions ?? null,
        })),
        deliveryAddress: preParsed.deliveryAddress ?? null,
        deliveryTime: preParsed.deliveryTime ?? null,
        substitutionPolicy: preParsed.substitutionPolicy ?? null,
        budgetCents: preParsed.budgetCents ?? null,
        notes: preParsed.notes ?? null,
        confidence: preParsed.confidence ?? 0.7,
      }
    : await parseOrder(rawText);

  // 2) Resolve merchant → store URL.
  const merchant = await resolveMerchant(userId, parsed.merchantName, parsed.merchantCategory);

  // 3) Build a draft (never auto-checkout — this is a "ready to confirm" cart).
  const notesParts = [parsed.notes, parsed.deliveryAddress ? `Deliver to: ${parsed.deliveryAddress}` : null]
    .filter(Boolean)
    .join(" | ");

  const draft = await createCartDraft({
    userId,
    storeId: merchant.storeId,
    storeName: merchant.storeName,
    notes: notesParts || null,
    items: parsed.items.map((it) => ({
      name: [it.name, ...(it.modifiers ?? [])].filter(Boolean).join(" — "),
      quantity: it.quantity,
      notes: it.specialInstructions ?? null,
    })),
  });

  // 4) Build the deep link & log handoff.
  const deepLinkUrl = buildDeepLink(merchant.storeId, merchant.storeName, merchant.storeUrl);
  await logHandoff({ userId, draftId: draft.id, deepLinkUrl, source: "siri" });

  return {
    draftId: draft.id,
    deepLinkUrl,
    storeName: merchant.storeName,
    itemCount: parsed.items.length,
    parsed,
  };
}

export async function executeDoorDashReorder(
  userId: string,
  sourceDraftId?: string,
): Promise<DoorDashVoiceResult | null> {
  const last = sourceDraftId
    ? await getDraftWithItems(userId, sourceDraftId)
    : await getLatestDraft(userId);
  if (!last) return null;

  const draft = await createCartDraft({
    userId,
    storeId: last.draft.storeId,
    storeName: last.draft.storeName,
    notes: last.draft.notes,
    items: last.items.map((it) => ({
      name: it.name,
      quantity: it.quantity,
      unit: it.unit,
    })),
  });

  const deepLinkUrl = buildDeepLink(last.draft.storeId, last.draft.storeName);
  await logHandoff({ userId, draftId: draft.id, deepLinkUrl, source: "siri" });

  return {
    draftId: draft.id,
    deepLinkUrl,
    storeName: last.draft.storeName,
    itemCount: last.items.length,
    parsed: {
      merchantName: last.draft.storeName,
      merchantCategory: null,
      items: last.items.map((it) => ({
        name: it.name,
        quantity: it.quantity,
        modifiers: [],
        specialInstructions: null,
      })),
      deliveryAddress: null,
      deliveryTime: null,
      substitutionPolicy: null,
      budgetCents: null,
      notes: last.draft.notes,
      confidence: 1,
    },
  };
}
