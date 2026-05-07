import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { and, eq, isNull, desc, inArray } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  groceryItemsTable,
  groceryCategoriesTable,
  doordashPreferencesTable,
  doordashOrderDraftsTable,
  doordashOrderDraftItemsTable,
  doordashHandoffLogsTable,
} from "@workspace/db/schema";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  buildDoorDashGroceryDraft,
  HANDOFF_MODES,
  type HandoffMode,
  type SubstitutionPolicy,
} from "../services/doordash/doordashGroceryAgent";
import { recordStapleQuantity } from "../services/personalization/pantryStaplesService";

const router: IRouter = Router();

// ─── Grocery draft route ────────────────────────────────────────────────────

const groceryDraftItemSchema = z.object({
  name: z.string().min(1).max(512),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).optional(),
  groceryItemId: z.string().uuid().optional(),
});

const groceryDraftSchema = z.object({
  items: z.array(groceryDraftItemSchema).max(200).optional(),
  storePreference: z.string().max(255).optional(),
  storeId: z.string().max(128).optional(),
  deliveryAddress: z.string().max(512).optional(),
  substitutionPolicy: z
    .enum(["best_match", "specific_only", "no_substitutions", "contact_me"])
    .optional(),
  handoffMode: z.enum(HANDOFF_MODES as unknown as [HandoffMode, ...HandoffMode[]]).optional(),
  notes: z.string().max(1000).optional(),
});

router.post("/doordash/grocery-draft", requireAuth, async (req, res) => {
  const auth = req as AuthRequest;
  const userId = auth.userId;
  const parsed = groceryDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(422).json({ error: "ValidationError", message: parsed.error.message });
  }
  const result = await buildDoorDashGroceryDraft({
    userId,
    items: parsed.data.items,
    storePreference: parsed.data.storePreference ?? null,
    storeId: parsed.data.storeId ?? null,
    deliveryAddress: parsed.data.deliveryAddress ?? null,
    substitutionPolicy: parsed.data.substitutionPolicy as SubstitutionPolicy | undefined,
    handoffMode: parsed.data.handoffMode,
    notes: parsed.data.notes ?? null,
    source: "web",
  });
  if (result.status === "not_configured") {
    return res.status(501).json({ status: result.status, message: result.spokenReply });
  }
  return res.status(201).json(result);
});

// ─── Schemas ────────────────────────────────────────────────────────────────

const setPreferredStoreSchema = z.object({
  storeName: z.string().max(255).optional(),
  storeId: z.string().max(128).optional(),
  storeUrl: z.string().max(1024).optional(),
});

const handoffItemSchema = z.object({
  groceryItemId: z.string().uuid().optional(),
  name: z.string().min(1).max(512),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).optional(),
});

const createHandoffSchema = z.object({
  storeId: z.string().max(128).optional(),
  storeName: z.string().max(255).optional(),
  storeUrl: z.string().max(1024).optional(),
  items: z.array(handoffItemSchema).min(1).max(200),
});

// ─── Helpers ────────────────────────────────────────────────────────────────

// Deep-link construction is delegated to doordashHandoffService.buildDeepLink,
// which enforces the https + doordash.com host allowlist (security-critical).

type UserId = `${string}-${string}-${string}-${string}-${string}`;

async function getPreferences(userId: string) {
  const prefs = await db.query.doordashPreferencesTable.findMany({
    where: and(
      eq(doordashPreferencesTable.userId, userId as UserId),
      isNull(doordashPreferencesTable.deletedAt),
    ),
  });
  const map: Record<string, string> = {};
  for (const p of prefs) map[p.label] = p.value;
  return map;
}

async function upsertPreference(userId: string, label: string, value: string) {
  const existing = await db.query.doordashPreferencesTable.findFirst({
    where: and(
      eq(doordashPreferencesTable.userId, userId as UserId),
      eq(doordashPreferencesTable.label, label),
    ),
  });
  if (existing) {
    await db
      .update(doordashPreferencesTable)
      .set({ value, updatedAt: new Date() })
      .where(eq(doordashPreferencesTable.id, existing.id));
  } else {
    await db.insert(doordashPreferencesTable).values({
      userId: userId as UserId,
      label,
      value,
      source: "web",
    });
  }
}

// ─── Routes ─────────────────────────────────────────────────────────────────

router.get("/doordash/grocery-items", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;

  const items = await db
    .select({
      id: groceryItemsTable.id,
      name: groceryItemsTable.name,
      quantity: groceryItemsTable.quantity,
      unit: groceryItemsTable.unit,
      notes: groceryItemsTable.notes,
      categoryId: groceryItemsTable.categoryId,
      categoryName: groceryCategoriesTable.name,
    })
    .from(groceryItemsTable)
    .leftJoin(groceryCategoriesTable, eq(groceryItemsTable.categoryId, groceryCategoriesTable.id))
    .where(
      and(
        eq(groceryItemsTable.userId, userId as UserId),
        eq(groceryItemsTable.purchased, 0),
        isNull(groceryItemsTable.deletedAt),
      ),
    );

  res.json({ items });
});

router.get("/doordash/preferred-store", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const prefs = await getPreferences(userId);
  res.json({
    storeId: prefs["preferred_store_id"] ?? null,
    storeName: prefs["preferred_store_name"] ?? null,
    storeUrl: prefs["preferred_store_url"] ?? null,
  });
});

router.put("/doordash/preferred-store", requireAuth, async (req, res) => {
  const parsed = setPreferredStoreSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const userId = (req as AuthRequest).userId;
  const { storeId, storeName, storeUrl } = parsed.data;

  if (storeId !== undefined) await upsertPreference(userId, "preferred_store_id", storeId);
  if (storeName !== undefined) await upsertPreference(userId, "preferred_store_name", storeName);
  if (storeUrl !== undefined) await upsertPreference(userId, "preferred_store_url", storeUrl);

  const prefs = await getPreferences(userId);
  res.json({
    storeId: prefs["preferred_store_id"] ?? null,
    storeName: prefs["preferred_store_name"] ?? null,
    storeUrl: prefs["preferred_store_url"] ?? null,
  });
});

router.post("/doordash/handoff", requireAuth, async (req, res) => {
  const parsed = createHandoffSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const userId = (req as AuthRequest).userId;
  const { storeId, storeName, storeUrl, items } = parsed.data;

  const deepLinkUrl = buildDeepLink(storeId, storeName, storeUrl);

  const [draft] = await db
    .insert(doordashOrderDraftsTable)
    .values({
      userId: userId as UserId,
      storeId: storeId ?? null,
      storeName: storeName ?? null,
      confirmedAt: new Date(),
      source: "web",
    })
    .returning();

  await db.insert(doordashOrderDraftItemsTable).values(
    items.map((item) => ({
      userId: userId as UserId,
      draftId: draft.id,
      groceryItemId: item.groceryItemId
        ? (item.groceryItemId as UserId)
        : undefined,
      name: item.name,
      quantity: item.quantity ?? 1,
      unit: item.unit ?? null,
      source: "web" as const,
    })),
  );

  await db.insert(doordashHandoffLogsTable).values({
    userId: userId as UserId,
    draftId: draft.id,
    handoffMode: "deep_link",
    deepLinkUrl,
    succeeded: 1,
    source: "web",
  });

  res.status(201).json({ deepLinkUrl, draftId: draft.id });
});

router.get("/doordash/drafts", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;

  const drafts = await db.query.doordashOrderDraftsTable.findMany({
    where: and(
      eq(doordashOrderDraftsTable.userId, userId as UserId),
      isNull(doordashOrderDraftsTable.deletedAt),
    ),
    orderBy: [desc(doordashOrderDraftsTable.createdAt)],
    limit: 20,
  });

  const draftIds = drafts.map((d) => d.id);
  const allItems =
    draftIds.length > 0
      ? await db.query.doordashOrderDraftItemsTable.findMany({
          where: and(
            isNull(doordashOrderDraftItemsTable.deletedAt),
          ),
        })
      : [];

  const itemsByDraft = allItems.reduce<Record<string, typeof allItems>>((acc, item) => {
    if (!acc[item.draftId]) acc[item.draftId] = [];
    acc[item.draftId].push(item);
    return acc;
  }, {});

  const result = drafts.map((d) => ({
    id: d.id,
    storeId: d.storeId,
    storeName: d.storeName,
    createdAt: d.createdAt,
    skippedStaples: d.skippedStaples ?? [],
    items: (itemsByDraft[d.id] ?? []).map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      groceryItemId: i.groceryItemId,
    })),
  }));

  res.json({ drafts: result });
});

// ─── Voice/AI extensions ────────────────────────────────────────────────────

import { parseOrder } from "../services/doordash/doordashOrderParserService";
import { executeDoorDashReorder } from "../services/doordash/doordashVoiceAgent";
import { getDraftWithItems } from "../services/doordash/doordashCartDraftService";
import { buildDeepLink } from "../services/doordash/doordashHandoffService";

const parseOrderSchema = z.object({ text: z.string().min(1).max(2000) });

router.post("/doordash/parse-order", requireAuth, async (req, res) => {
  const parsed = parseOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  try {
    const result = await parseOrder(parsed.data.text);
    res.json(result);
  } catch (err) {
    req.log.error({ err }, "doordash parse-order failed");
    res.status(500).json({ error: "ParseFailed", message: "Could not parse order." });
  }
});

const reorderSchema = z.object({ draftId: z.string().uuid().optional() }).optional();

router.post("/doordash/reorder", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const sourceDraftId = parsed.data?.draftId;
  const result = await executeDoorDashReorder(userId, sourceDraftId);
  if (!result) {
    res.status(404).json({ error: "NoPreviousOrder", message: "No previous DoorDash order to reorder." });
    return;
  }
  res.json({ deepLinkUrl: result.deepLinkUrl, draftId: result.draftId });
});

router.get("/doordash/drafts/:draftId", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const draftId = String(req.params.draftId ?? "");
  const found = await getDraftWithItems(userId, draftId);
  if (!found) {
    res.status(404).json({ error: "NotFound", message: "Draft not found." });
    return;
  }
  res.json({
    id: found.draft.id,
    storeId: found.draft.storeId,
    storeName: found.draft.storeName,
    createdAt: found.draft.createdAt,
    deepLinkUrl: buildDeepLink(found.draft.storeId, found.draft.storeName),
    skippedStaples: found.draft.skippedStaples ?? [],
    items: found.items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      groceryItemId: i.groceryItemId,
    })),
  });
});

const addDraftItemSchema = z.object({
  name: z.string().min(1).max(512),
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).nullable().optional(),
  groceryItemId: z.string().uuid().nullable().optional(),
});

router.post("/doordash/drafts/:draftId/items", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const draftId = String(req.params.draftId ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    res.status(422).json({ error: "ValidationError", message: "Invalid draftId (must be UUID)." });
    return;
  }
  const parsed = addDraftItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }

  const found = await getDraftWithItems(userId, draftId);
  if (!found) {
    res.status(404).json({ error: "NotFound", message: "Draft not found." });
    return;
  }

  const incomingName = parsed.data.name.trim();
  const incomingQty = parsed.data.quantity ?? 1;
  const incomingUnit = parsed.data.unit ?? null;
  await db.insert(doordashOrderDraftItemsTable).values({
    userId: userId as UserId,
    draftId,
    name: incomingName,
    quantity: incomingQty,
    unit: incomingUnit,
    groceryItemId: parsed.data.groceryItemId
      ? (parsed.data.groceryItemId as UserId)
      : undefined,
    source: "web" as const,
  });

  // If the new item matches one of the draft's skipped staples, drop it from
  // the list so the UI chip disappears immediately.
  const existingSkipped = found.draft.skippedStaples ?? [];
  const incomingNorm = incomingName.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const filtered = existingSkipped.filter((s) => {
    const norm = s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    return norm !== incomingNorm;
  });
  const matchedSkipped = filtered.length !== existingSkipped.length;
  if (matchedSkipped) {
    await db
      .update(doordashOrderDraftsTable)
      .set({ skippedStaples: filtered, updatedAt: new Date() })
      .where(eq(doordashOrderDraftsTable.id, draftId));
    // Remember the qty + unit the user chose so the inline editor can pre-fill
    // it next time they un-skip this same staple. Fire-and-forget.
    await recordStapleQuantity(userId, incomingName, incomingQty, incomingUnit, {
      rowSource: "web",
    });
  }

  const refreshed = await getDraftWithItems(userId, draftId);
  if (!refreshed) {
    res.status(404).json({ error: "NotFound", message: "Draft not found." });
    return;
  }
  res.json({
    id: refreshed.draft.id,
    storeId: refreshed.draft.storeId,
    storeName: refreshed.draft.storeName,
    createdAt: refreshed.draft.createdAt,
    skippedStaples: refreshed.draft.skippedStaples ?? [],
    items: refreshed.items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      groceryItemId: i.groceryItemId,
    })),
  });
});

// ─── Phase 11: Address book ─────────────────────────────────────────────────

import * as addressService from "../services/doordash/doordashAddressService";
import * as favoriteService from "../services/doordash/doordashFavoriteMerchantService";
import * as templateService from "../services/doordash/doordashReorderTemplateService";
import * as historyService from "../services/doordash/doordashOrderHistoryService";
import {
  createRestaurantOrderDraft,
  createOrderFromTemplate,
} from "../services/doordash/doordashRestaurantOrderService";
import { matchItem } from "../services/doordash/doordashMenuMatchService";

const uuidParamSchema = z.object({ id: z.string().uuid() });
const orderHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional(),
});

function parseIdParam(req: { params: { id?: string } }, res: import("express").Response): string | null {
  const parsed = uuidParamSchema.safeParse({ id: req.params.id });
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return parsed.data.id;
}

const addressInputSchema = z.object({
  label: z.string().max(64).nullable().optional(),
  recipientName: z.string().max(128).nullable().optional(),
  line1: z.string().min(1).max(255),
  line2: z.string().max(255).nullable().optional(),
  city: z.string().max(128).nullable().optional(),
  region: z.string().max(64).nullable().optional(),
  postalCode: z.string().max(32).nullable().optional(),
  country: z.string().max(2).nullable().optional(),
  instructions: z.string().max(500).nullable().optional(),
  isDefault: z.boolean().optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
});

router.get("/doordash/addresses", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await addressService.listAddresses(userId);
  res.json({ addresses: rows });
});

router.post("/doordash/addresses", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = addressInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await addressService.createAddress(userId, {
    ...parsed.data,
    country: parsed.data.country ?? "US",
  });
  res.status(201).json({ address: row });
});

router.put("/doordash/addresses/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const parsed = addressInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await addressService.updateAddress(userId, id, parsed.data);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Address not found." });
    return;
  }
  res.json({ address: row });
});

router.delete("/doordash/addresses/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const row = await addressService.deleteAddress(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Address not found." });
    return;
  }
  res.json({ ok: true });
});

// ─── Phase 11: Favorite merchants ───────────────────────────────────────────

const favoriteInputSchema = z.object({
  name: z.string().min(1).max(255),
  vertical: z.string().max(32).optional(),
  merchantId: z.string().uuid().nullable().optional(),
  deepLinkUrl: z.string().url().max(1024).nullable().optional(),
  rank: z.number().int().min(0).optional(),
});

router.get("/doordash/favorite-merchants", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await favoriteService.listFavorites(userId);
  res.json({ favorites: rows });
});

router.post("/doordash/favorite-merchants", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = favoriteInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await favoriteService.createFavorite(userId, parsed.data);
  res.status(201).json({ favorite: row });
});

router.put("/doordash/favorite-merchants/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const parsed = favoriteInputSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const row = await favoriteService.updateFavorite(userId, id, parsed.data);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Favorite not found." });
    return;
  }
  res.json({ favorite: row });
});

router.delete("/doordash/favorite-merchants/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const row = await favoriteService.deleteFavorite(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Favorite not found." });
    return;
  }
  res.json({ ok: true });
});

// ─── Phase 11: Reorder templates ────────────────────────────────────────────

router.get("/doordash/reorder-templates", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const rows = await templateService.listTemplates(userId);
  res.json({ templates: rows });
});

const templateInputSchema = z.object({
  name: z.string().min(1).max(255),
  fromLatestDraft: z.boolean().optional(),
  vertical: z.string().max(32).optional(),
  merchantId: z.string().uuid().nullable().optional(),
  merchantName: z.string().max(255).nullable().optional(),
  deliveryAddressId: z.string().uuid().nullable().optional(),
  snapshot: z
    .object({
      items: z.array(
        z.object({
          name: z.string(),
          quantity: z.number().int().positive().optional(),
          unit: z.string().nullable().optional(),
          modifiers: z
            .array(z.object({ name: z.string(), quantity: z.number().int().positive() }))
            .optional(),
          specialInstructions: z.string().nullable().optional(),
        }),
      ),
      notes: z.string().nullable().optional(),
      specialInstructions: z.string().nullable().optional(),
      substitutionPolicy: z.string().nullable().optional(),
      handoffMode: z.string().nullable().optional(),
    })
    .optional(),
});

router.post("/doordash/reorder-templates", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = templateInputSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const { fromLatestDraft, snapshot, ...rest } = parsed.data;
  if (fromLatestDraft) {
    const row = await templateService.createTemplateFromLatestDraft(userId, rest.name);
    if (!row) {
      res.status(404).json({ error: "NoDraft", message: "No recent draft to snapshot." });
      return;
    }
    res.status(201).json({ template: row });
    return;
  }
  if (!snapshot) {
    res.status(422).json({ error: "ValidationError", message: "snapshot or fromLatestDraft required" });
    return;
  }
  const row = await templateService.createTemplate(userId, { ...rest, snapshot });
  res.status(201).json({ template: row });
});

router.delete("/doordash/reorder-templates/:id", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const row = await templateService.deleteTemplate(userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Template not found." });
    return;
  }
  res.json({ ok: true });
});

router.post("/doordash/reorder-templates/:id/use", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const id = parseIdParam(req, res);
  if (!id) return;
  const result = await createOrderFromTemplate(userId, id, "web");
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Template not found." });
    return;
  }
  res.json(result);
});

// ─── Phase 11: Order history ────────────────────────────────────────────────

router.get("/doordash/order-history", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const q = orderHistoryQuerySchema.safeParse(req.query);
  if (!q.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(q.error) });
    return;
  }
  const limit = q.data.limit ?? 50;
  const rows = await historyService.listHistory(userId, limit);

  // Join skippedStaples from the linked drafts so the order history surface
  // can show the same un-skip controls that the recent-drafts list shows.
  const draftIds = Array.from(
    new Set(rows.map((r) => r.draftId).filter((d): d is string => !!d)),
  );
  const draftsById = new Map<string, string[]>();
  if (draftIds.length > 0) {
    const drafts = await db
      .select({
        id: doordashOrderDraftsTable.id,
        skippedStaples: doordashOrderDraftsTable.skippedStaples,
      })
      .from(doordashOrderDraftsTable)
      .where(
        and(
          eq(doordashOrderDraftsTable.userId, userId as UserId),
          isNull(doordashOrderDraftsTable.deletedAt),
          inArray(doordashOrderDraftsTable.id, draftIds),
        ),
      );
    for (const d of drafts) {
      draftsById.set(d.id, d.skippedStaples ?? []);
    }
  }

  const orders = rows.map((r) => ({
    ...r,
    skippedStaples: r.draftId ? draftsById.get(r.draftId) ?? [] : [],
  }));
  res.json({ orders });
});

// ─── Phase 11: Restaurant draft (and other verticals) ───────────────────────

const restaurantDraftSchema = z.object({
  text: z.string().min(1).max(4000).optional(),
  vertical: z
    .enum(["restaurant", "grocery", "convenience", "retail", "pharmacy", "household", "unknown"])
    .optional(),
  deliveryAddress: z.string().max(512).nullable().optional(),
  deliveryAddressId: z.string().uuid().nullable().optional(),
  preParsed: z
    .object({
      merchantName: z.string().nullable().optional(),
      merchantCategory: z
        .enum(["restaurant", "grocery", "convenience", "retail", "pharmacy", "household", "unknown"])
        .nullable()
        .optional(),
      items: z.array(
        z.object({
          name: z.string().min(1).max(512),
          quantity: z.number().int().positive().optional(),
          modifiers: z
            .array(
              z.union([
                z.string(),
                z.object({ name: z.string(), quantity: z.number().int().positive().optional() }),
              ]),
            )
            .optional(),
          specialInstructions: z.string().nullable().optional(),
        }),
      ),
      notes: z.string().nullable().optional(),
      substitutionPolicy: z.string().nullable().optional(),
      budgetCents: z.number().int().nonnegative().nullable().optional(),
    })
    .optional(),
});

router.post("/doordash/restaurant-draft", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = restaurantDraftSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  if (!parsed.data.text && !parsed.data.preParsed) {
    res.status(422).json({ error: "ValidationError", message: "text or preParsed required" });
    return;
  }
  try {
    const result = await createRestaurantOrderDraft({
      userId,
      text: parsed.data.text,
      vertical: parsed.data.vertical,
      deliveryAddress: parsed.data.deliveryAddress ?? null,
      deliveryAddressId: parsed.data.deliveryAddressId ?? null,
      preParsed: parsed.data.preParsed
        ? {
            ...parsed.data.preParsed,
            items: parsed.data.preParsed.items.map((it) => ({
              name: it.name,
              quantity: it.quantity ?? 1,
              modifiers: (it.modifiers ?? []).map((m) =>
                typeof m === "string"
                  ? { name: m, quantity: 1 }
                  : { name: m.name, quantity: m.quantity ?? 1 },
              ),
              specialInstructions: it.specialInstructions ?? null,
            })),
          }
        : undefined,
      source: "web",
    });
    res.status(201).json(result);
  } catch (err) {
    req.log.error({ err }, "restaurant-draft failed");
    res.status(500).json({ error: "DraftFailed", message: "Could not build restaurant draft." });
  }
});

// ─── Phase 11: Menu match ───────────────────────────────────────────────────

const menuMatchSchema = z.object({
  itemName: z.string().min(1).max(512),
  merchantId: z.string().uuid().nullable().optional(),
  storeId: z.string().max(128).nullable().optional(),
});

router.post("/doordash/menu-match", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const parsed = menuMatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: z.prettifyError(parsed.error) });
    return;
  }
  const result = await matchItem(userId, parsed.data.itemName, {
    merchantId: parsed.data.merchantId ?? null,
    storeId: parsed.data.storeId ?? null,
  });
  res.json(result);
});

export default router;
