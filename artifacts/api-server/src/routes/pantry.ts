import { Router, type IRouter, type Response } from "express";
import express from "express";
import { z } from "zod/v4";
import { requireAuth, type AuthRequest } from "../middleware/requireAuth";
import {
  recordScan,
  listScans,
  getScanWithDetections,
  deleteScan,
} from "../services/pantry/fridgeScanService";
import { analyzeFridgeImage } from "../services/pantry/fridgeVisionService";
import { ObjectStorageService } from "../lib/objectStorage";
import { findCookableRecipes } from "../services/pantry/cookableRecipesService";
import {
  db,
  pantryItemsTable,
  fridgeDetectedItemsTable,
} from "@workspace/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { recordSyncEventSilent } from "../services/sync/syncEventService";
import { invalidateMissingCountsCache } from "../services/meals/missingCountsCache";

const router: IRouter = Router();

const uuidParam = z.object({ id: z.string().uuid() });
function parseId(req: { params: { id?: string } }, res: Response): string | null {
  const p = uuidParam.safeParse({ id: req.params.id });
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id (must be UUID)." });
    return null;
  }
  return p.data.id;
}

const detectedItemSchema = z.object({
  name: z.string().min(1),
  category: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).nullable().optional(),
  estimatedQuantity: z.number().nonnegative().nullable().optional(),
  unit: z.string().nullable().optional(),
});

const recordScanBody = z.object({
  imageUrl: z
    .string()
    .min(1)
    .refine((v) => !v.startsWith("data:"), {
      message: "imageUrl must not be a data URL — upload to object storage first.",
    }),
  visionModel: z.string().nullable().optional(),
  summary: z.string().nullable().optional(),
  detectedItems: z.array(detectedItemSchema).default([]),
  source: z.enum(["web", "mobile", "siri", "ai", "system"]).optional(),
});

router.post("/pantry/scans", requireAuth, async (req: AuthRequest, res) => {
  const parsed = recordScanBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await recordScan(req.userId, parsed.data);
  res.status(201).json(result);
});

// ─── Analyze image (vision) and record scan ──────────────────────────────────
//
// Accepts a base64 (or data URL) image, runs OpenAI vision to detect items,
// then forwards to recordScan. Body limit is bumped on this route only — the
// global express.json() limit (100kb) is far too small for photo uploads.

const analyzeBody = z.object({
  imageBase64: z.string().min(100).max(8 * 1024 * 1024),
  source: z.enum(["web", "mobile", "siri", "ai", "system"]).optional(),
});

const objectStorage = new ObjectStorageService();

function decodeImagePayload(payload: string): { buffer: Buffer; contentType: string } {
  let contentType = "image/jpeg";
  let base64 = payload;
  if (payload.startsWith("data:")) {
    const match = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(payload);
    if (match) {
      if (match[1]) contentType = match[1];
      base64 = match[2] ?? "";
    }
  }
  return { buffer: Buffer.from(base64, "base64"), contentType };
}

router.post(
  "/pantry/scans/analyze-image",
  express.json({ limit: "12mb" }),
  requireAuth,
  async (req: AuthRequest, res) => {
    const parsed = analyzeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "ValidationError", message: parsed.error.message });
      return;
    }

    let vision;
    try {
      vision = await analyzeFridgeImage(parsed.data.imageBase64);
    } catch (err) {
      req.log.error({ err }, "fridge vision analyze failed");
      res.status(502).json({
        error: "VisionUnavailable",
        message: "Couldn't analyze the photo right now. Please try again.",
      });
      return;
    }

    // Persist the photo to object storage so the row only carries a short
    // reference URL — never an embedded data URL. We store the canonical
    // API-served path so clients can fetch it directly.
    let imageUrl: string;
    try {
      const { buffer, contentType } = decodeImagePayload(parsed.data.imageBase64);
      const objectPath = await objectStorage.uploadBuffer(
        buffer,
        contentType,
        "fridge-scans",
      );
      // ACL must succeed — without it the object's owner is unknown and the
      // GET /storage/objects/* route returns 403, leaving an unreadable row.
      await objectStorage.trySetObjectEntityAclPolicy(objectPath, {
        owner: req.userId,
        visibility: "private",
      });
      // objectPath is `/objects/fridge-scans/<uuid>`; the storage router is
      // mounted under `/api/storage`, so the publicly-fetchable URL is
      // `/api/storage/objects/fridge-scans/<uuid>`.
      imageUrl = `/api/storage${objectPath}`;
    } catch (err) {
      req.log.error({ err }, "fridge scan object storage upload failed");
      res.status(502).json({
        error: "StorageUnavailable",
        message: "Couldn't save the photo. Please try again.",
      });
      return;
    }

    const result = await recordScan(req.userId, {
      imageUrl,
      visionModel: vision.visionModel,
      summary: vision.summary,
      detectedItems: vision.detectedItems,
      source: parsed.data.source ?? "mobile",
    });
    res.status(201).json(result);
  },
);

router.get("/pantry/scans", requireAuth, async (req: AuthRequest, res) => {
  const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : undefined;
  const scans = await listScans(req.userId, {
    limit: Number.isFinite(limit) ? limit : undefined,
  });
  res.json({ scans });
});

router.get("/pantry/scans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const result = await getScanWithDetections(req.userId, id);
  if (!result) {
    res.status(404).json({ error: "NotFound", message: "Scan not found." });
    return;
  }
  res.json(result);
});

router.delete("/pantry/scans/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const row = await deleteScan(req.userId, id);
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Scan not found." });
    return;
  }
  void recordSyncEventSilent({
    userId: req.userId,
    objectType: "fridge_scan",
    objectId: row.id,
    operation: "delete",
    source: "web",
  });
  res.json({ ok: true });
});

const cookableBody = z.object({
  ingredient: z.string().nullable().optional(),
  limit: z.number().int().positive().max(100).optional(),
});

router.post("/pantry/cookable", requireAuth, async (req: AuthRequest, res) => {
  const parsed = cookableBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const result = await findCookableRecipes(req.userId, {
    ingredient: parsed.data.ingredient ?? null,
    limit: parsed.data.limit,
  });
  res.json(result);
});

// ─── Scan confirm / reject ────────────────────────────────────────────────────

const dualUuidParam = z.object({ id: z.string().uuid(), itemId: z.string().uuid() });

const confirmBody = z.object({
  quantity: z.number().positive().optional(),
  unit: z.string().max(32).nullable().optional(),
});

router.post("/pantry/scans/:id/items/:itemId/confirm", requireAuth, async (req: AuthRequest, res) => {
  const p = dualUuidParam.safeParse(req.params);
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id(s)." });
    return;
  }
  const body = confirmBody.safeParse(req.body ?? {});
  if (!body.success) {
    res.status(422).json({ error: "ValidationError", message: body.error.message });
    return;
  }

  const [detected] = await db
    .select()
    .from(fridgeDetectedItemsTable)
    .where(
      and(
        eq(fridgeDetectedItemsTable.id, p.data.itemId),
        eq(fridgeDetectedItemsTable.scanId, p.data.id),
        eq(fridgeDetectedItemsTable.userId, req.userId),
        isNull(fridgeDetectedItemsTable.deletedAt),
      ),
    )
    .limit(1);

  if (!detected) {
    res.status(404).json({ error: "NotFound", message: "Detected item not found." });
    return;
  }

  const qty = body.data.quantity ?? detected.estimatedQuantity ?? 1;
  const unit = body.data.unit ?? detected.unit ?? null;
  const norm = detected.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const [upserted] = await db
    .insert(pantryItemsTable)
    .values({
      userId: req.userId,
      name: detected.name,
      normalizedName: norm,
      category: detected.category ?? null,
      quantity: qty,
      unit,
      source: "web",
    })
    .onConflictDoUpdate({
      target: [pantryItemsTable.userId, pantryItemsTable.normalizedName],
      set: {
        quantity: sql`${pantryItemsTable.quantity} + EXCLUDED.quantity`,
        unit: sql`COALESCE(${pantryItemsTable.unit}, EXCLUDED.unit)`,
        category: sql`COALESCE(${pantryItemsTable.category}, EXCLUDED.category)`,
        updatedAt: new Date(),
      },
    })
    .returning({ id: pantryItemsTable.id });

  if (upserted) {
    await db
      .update(fridgeDetectedItemsTable)
      .set({ pantryItemId: upserted.id, updatedAt: new Date() })
      .where(eq(fridgeDetectedItemsTable.id, p.data.itemId));

    void recordSyncEventSilent({
      userId: req.userId,
      objectType: "pantry_item",
      objectId: upserted.id,
      operation: "update",
      source: "web",
    });
    invalidateMissingCountsCache(req.userId);
  }

  res.json({ ok: true });
});

router.post("/pantry/scans/:id/items/:itemId/reject", requireAuth, async (req: AuthRequest, res) => {
  const p = dualUuidParam.safeParse(req.params);
  if (!p.success) {
    res.status(422).json({ error: "ValidationError", message: "Invalid id(s)." });
    return;
  }

  const [row] = await db
    .update(fridgeDetectedItemsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(fridgeDetectedItemsTable.id, p.data.itemId),
        eq(fridgeDetectedItemsTable.scanId, p.data.id),
        eq(fridgeDetectedItemsTable.userId, req.userId),
        isNull(fridgeDetectedItemsTable.deletedAt),
      ),
    )
    .returning({ id: fridgeDetectedItemsTable.id });

  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Detected item not found." });
    return;
  }

  res.json({ ok: true });
});

// ─── Pantry items CRUD ────────────────────────────────────────────────────────

const listItemsQuery = z.object({
  category: z.string().optional(),
  location: z.string().optional(),
  limit: z.coerce.number().int().positive().max(200).optional(),
});

const createItemBody = z.object({
  name: z.string().min(1),
  category: z.string().max(64).nullable().optional(),
  location: z.enum(["pantry", "fridge", "freezer"]).optional(),
  quantity: z.number().nonnegative().optional(),
  unit: z.string().max(32).nullable().optional(),
  expiresOn: z.string().nullable().optional(),
});

const updateItemBody = z.object({
  name: z.string().min(1).optional(),
  category: z.string().max(64).nullable().optional(),
  location: z.enum(["pantry", "fridge", "freezer"]).optional(),
  quantity: z.number().nonnegative().optional(),
  unit: z.string().max(32).nullable().optional(),
  expiresOn: z.string().nullable().optional(),
});

router.get("/pantry/items", requireAuth, async (req: AuthRequest, res) => {
  const parsed = listItemsQuery.safeParse(req.query);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const { category, location, limit } = parsed.data;
  const conds = [eq(pantryItemsTable.userId, req.userId), isNull(pantryItemsTable.deletedAt)];
  if (category) {
    const { ilike } = await import("drizzle-orm");
    conds.push(ilike(pantryItemsTable.category, category));
  }
  if (location) conds.push(eq(pantryItemsTable.location, location));

  const items = await db
    .select()
    .from(pantryItemsTable)
    .where(and(...conds))
    .orderBy(asc(pantryItemsTable.name))
    .limit(limit ?? 100);

  res.json({ items });
});

router.post("/pantry/items", requireAuth, async (req: AuthRequest, res) => {
  const parsed = createItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const norm = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

  const [item] = await db
    .insert(pantryItemsTable)
    .values({
      userId: req.userId,
      name: parsed.data.name,
      normalizedName: norm,
      category: parsed.data.category ?? null,
      location: parsed.data.location ?? "pantry",
      quantity: parsed.data.quantity ?? 1,
      unit: parsed.data.unit ?? null,
      expiresOn: parsed.data.expiresOn ?? null,
      source: "web",
    })
    .onConflictDoUpdate({
      target: [pantryItemsTable.userId, pantryItemsTable.normalizedName],
      set: {
        quantity: sql`${pantryItemsTable.quantity} + EXCLUDED.quantity`,
        unit: sql`COALESCE(${pantryItemsTable.unit}, EXCLUDED.unit)`,
        category: sql`COALESCE(${pantryItemsTable.category}, EXCLUDED.category)`,
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!item) {
    res.status(500).json({ error: "InternalError", message: "Failed to create pantry item." });
    return;
  }
  void recordSyncEventSilent({ userId: req.userId, objectType: "pantry_item", objectId: item.id, operation: "create", source: "web" });
  invalidateMissingCountsCache(req.userId);
  res.status(201).json({ item });
});

router.patch("/pantry/items/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const parsed = updateItemBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ error: "ValidationError", message: parsed.error.message });
    return;
  }
  const { name, ...rest } = parsed.data;
  const setValues: Record<string, unknown> = { ...rest, updatedAt: new Date() };
  if (name !== undefined) {
    setValues.name = name;
    setValues.normalizedName = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }
  const [item] = await db
    .update(pantryItemsTable)
    .set(setValues)
    .where(and(eq(pantryItemsTable.id, id), eq(pantryItemsTable.userId, req.userId), isNull(pantryItemsTable.deletedAt)))
    .returning();
  if (!item) {
    res.status(404).json({ error: "NotFound", message: "Pantry item not found." });
    return;
  }
  void recordSyncEventSilent({ userId: req.userId, objectType: "pantry_item", objectId: item.id, operation: "update", source: "web" });
  invalidateMissingCountsCache(req.userId);
  res.json({ item });
});

router.delete("/pantry/items/:id", requireAuth, async (req: AuthRequest, res) => {
  const id = parseId(req, res);
  if (!id) return;
  const [row] = await db
    .update(pantryItemsTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(pantryItemsTable.id, id), eq(pantryItemsTable.userId, req.userId), isNull(pantryItemsTable.deletedAt)))
    .returning({ id: pantryItemsTable.id });
  if (!row) {
    res.status(404).json({ error: "NotFound", message: "Pantry item not found." });
    return;
  }
  void recordSyncEventSilent({ userId: req.userId, objectType: "pantry_item", objectId: row.id, operation: "delete", source: "web" });
  invalidateMissingCountsCache(req.userId);
  res.json({ ok: true });
});

export default router;
