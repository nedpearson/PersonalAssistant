import { Router, type IRouter } from "express";
import { z } from "zod/v4";
import { and, eq, isNull, desc } from "drizzle-orm";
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

function buildDeepLinkUrl(storeId?: string, storeName?: string, storeUrl?: string): string {
  if (storeUrl) return storeUrl;
  if (storeId) return `https://www.doordash.com/store/${storeId}/`;
  if (storeName) return `https://www.doordash.com/search/store/?q=${encodeURIComponent(storeName)}`;
  return "https://www.doordash.com/";
}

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

  const deepLinkUrl = buildDeepLinkUrl(storeId, storeName, storeUrl);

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

router.post("/doordash/reorder", requireAuth, async (req, res) => {
  const userId = (req as AuthRequest).userId;
  const result = await executeDoorDashReorder(userId);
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
    items: found.items.map((i) => ({
      id: i.id,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      groceryItemId: i.groceryItemId,
    })),
  });
});

export default router;
