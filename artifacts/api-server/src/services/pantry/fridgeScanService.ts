/**
 * Fridge / pantry scanner service.
 *
 * Phase 15 contract: the *client* (mobile camera + on-device or AI vision) sends
 * us a list of detected items with confidence scores. We:
 *   1. write a fridge_scans row (audit trail of what was captured)
 *   2. write a fridge_detected_items row per detection (raw vision output)
 *   3. upsert into pantry_items for any detection with confidence >= AUTO_ADD_THRESHOLD
 *      (low-confidence detections are stored but NOT auto-added to the pantry,
 *       so the user can confirm them in the UI without polluting their stock)
 *
 * No external vision call is made here — that happens client-side or in a
 * dedicated worker. Keeping this service deterministic makes scanning syncable
 * across web / mobile / Siri without leaking provider quirks into the contract.
 */
import {
  db,
  fridgeScansTable,
  fridgeDetectedItemsTable,
  pantryItemsTable,
  type FridgeScan,
  type FridgeDetectedItem,
} from "@workspace/db";
import { and, desc, eq, isNull, sql, isNotNull } from "drizzle-orm";
import { invalidateMissingCountsCache } from "../meals/missingCountsCache";
import { ObjectStorageService } from "../../lib/objectStorage";
import { logger } from "../../lib/logger";

export const FRIDGE_SCAN_OBJECT_SUBDIR = "fridge-scans";
const ORPHAN_GRACE_MS = 24 * 60 * 60 * 1000;

export const AUTO_ADD_CONFIDENCE_THRESHOLD = 0.7;

export interface DetectedItemInput {
  name: string;
  category?: string | null;
  confidence?: number | null;
  estimatedQuantity?: number | null;
  unit?: string | null;
}

export interface RecordScanInput {
  imageUrl: string;
  visionModel?: string | null;
  summary?: string | null;
  detectedItems: DetectedItemInput[];
  source?: "web" | "mobile" | "siri" | "ai" | "system";
}

export interface RecordScanResult {
  scan: FridgeScan;
  detectedItems: FridgeDetectedItem[];
  pantryItemsUpserted: number;
  pantryItemsSkipped: number;
  thresholdUsed: number;
}

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function recordScan(
  userId: string,
  input: RecordScanInput,
): Promise<RecordScanResult> {
  const source = input.source ?? "mobile";

  const [scan] = await db
    .insert(fridgeScansTable)
    .values({
      userId,
      imageUrl: input.imageUrl,
      visionModel: input.visionModel ?? null,
      summary: input.summary ?? null,
      source,
    })
    .returning();
  if (!scan) throw new Error("failed to insert fridge_scan");

  const detectedRows: FridgeDetectedItem[] = [];
  let upserted = 0;
  let skipped = 0;

  for (const det of input.detectedItems) {
    const trimmedName = det.name.trim();
    if (!trimmedName) continue;

    const conf = typeof det.confidence === "number" ? det.confidence : null;
    const shouldAutoAdd = conf === null ? false : conf >= AUTO_ADD_CONFIDENCE_THRESHOLD;

    let pantryItemId: string | null = null;
    if (shouldAutoAdd) {
      pantryItemId = await upsertPantryItem(userId, {
        name: trimmedName,
        category: det.category ?? null,
        quantity: det.estimatedQuantity ?? 1,
        unit: det.unit ?? null,
        source,
      });
      upserted += 1;
    } else {
      skipped += 1;
    }

    const [row] = await db
      .insert(fridgeDetectedItemsTable)
      .values({
        userId,
        scanId: scan.id,
        pantryItemId,
        name: trimmedName,
        category: det.category ?? null,
        confidence: conf,
        estimatedQuantity: det.estimatedQuantity ?? null,
        unit: det.unit ?? null,
        source,
      })
      .returning();
    if (row) detectedRows.push(row);
  }

  if (upserted > 0) invalidateMissingCountsCache(userId);

  return {
    scan,
    detectedItems: detectedRows,
    pantryItemsUpserted: upserted,
    pantryItemsSkipped: skipped,
    thresholdUsed: AUTO_ADD_CONFIDENCE_THRESHOLD,
  };
}

/**
 * Atomic upsert keyed on `(userId, normalizedName)`. On conflict we ADD the
 * incoming quantity to the existing row (a fridge re-scan should never
 * destroy a prior stock count) in a single SQL round-trip. Concurrent scans
 * therefore cannot race: PostgreSQL serializes the conflict resolution.
 * The conf >= AUTO_ADD_CONFIDENCE_THRESHOLD gate stays in `recordScan` —
 * this function unconditionally writes whatever it is given.
 */
async function upsertPantryItem(
  userId: string,
  input: {
    name: string;
    category: string | null;
    quantity: number;
    unit: string | null;
    source: "web" | "mobile" | "siri" | "ai" | "system";
  },
): Promise<string> {
  const norm = normalizeName(input.name);
  const qty = input.quantity ?? 1;
  const [row] = await db
    .insert(pantryItemsTable)
    .values({
      userId,
      name: input.name,
      normalizedName: norm,
      category: input.category,
      quantity: qty,
      unit: input.unit,
      source: input.source,
    })
    .onConflictDoUpdate({
      target: [pantryItemsTable.userId, pantryItemsTable.normalizedName],
      set: {
        quantity: sql`${pantryItemsTable.quantity} + EXCLUDED.quantity`,
        // Prefer the prior value, fall back to the incoming one.
        unit: sql`COALESCE(${pantryItemsTable.unit}, EXCLUDED.unit)`,
        category: sql`COALESCE(${pantryItemsTable.category}, EXCLUDED.category)`,
        source: input.source,
        updatedAt: new Date(),
      },
    })
    .returning({ id: pantryItemsTable.id });
  if (!row) throw new Error("failed to upsert pantry_item");
  return row.id;
}

export async function listScans(
  userId: string,
  opts: { limit?: number } = {},
): Promise<Array<FridgeScan & { detectedCount: number }>> {
  const limit = Math.max(1, Math.min(50, opts.limit ?? 20));
  const scans = await db
    .select()
    .from(fridgeScansTable)
    .where(and(eq(fridgeScansTable.userId, userId), isNull(fridgeScansTable.deletedAt)))
    .orderBy(desc(fridgeScansTable.scannedAt))
    .limit(limit);

  const out: Array<FridgeScan & { detectedCount: number }> = [];
  for (const s of scans) {
    const dets = await db
      .select()
      .from(fridgeDetectedItemsTable)
      .where(
        and(
          eq(fridgeDetectedItemsTable.scanId, s.id),
          isNull(fridgeDetectedItemsTable.deletedAt),
        ),
      );
    out.push({ ...s, detectedCount: dets.length });
  }
  return out;
}

export async function getScanWithDetections(
  userId: string,
  scanId: string,
): Promise<{ scan: FridgeScan; detectedItems: FridgeDetectedItem[] } | null> {
  const [scan] = await db
    .select()
    .from(fridgeScansTable)
    .where(
      and(
        eq(fridgeScansTable.userId, userId),
        eq(fridgeScansTable.id, scanId),
        isNull(fridgeScansTable.deletedAt),
      ),
    );
  if (!scan) return null;
  const detectedItems = await db
    .select()
    .from(fridgeDetectedItemsTable)
    .where(
      and(
        eq(fridgeDetectedItemsTable.scanId, scan.id),
        isNull(fridgeDetectedItemsTable.deletedAt),
      ),
    );
  return { scan, detectedItems };
}

/**
 * Soft-deletes a scan and its detected items, then best-effort removes the
 * associated photo from object storage. Returns null if the scan was not
 * found (or already deleted) so callers can 404 cleanly.
 *
 * Storage cleanup is best-effort: if the bucket call fails the DB row is
 * still soft-deleted and the periodic `sweepOrphanedFridgeScanObjects` will
 * pick the file up later.
 */
export async function deleteScan(
  userId: string,
  scanId: string,
): Promise<{ id: string; imageUrl: string } | null> {
  const now = new Date();
  const [row] = await db
    .update(fridgeScansTable)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(fridgeScansTable.id, scanId),
        eq(fridgeScansTable.userId, userId),
        isNull(fridgeScansTable.deletedAt),
      ),
    )
    .returning({ id: fridgeScansTable.id, imageUrl: fridgeScansTable.imageUrl });
  if (!row) return null;

  // Cascade soft-delete to detected items so listScans/detail queries stay
  // consistent (the FK is ON DELETE CASCADE for hard deletes only).
  await db
    .update(fridgeDetectedItemsTable)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(fridgeDetectedItemsTable.scanId, scanId),
        eq(fridgeDetectedItemsTable.userId, userId),
        isNull(fridgeDetectedItemsTable.deletedAt),
      ),
    );

  if (row.imageUrl) {
    try {
      const storage = new ObjectStorageService();
      await storage.deleteObjectByPath(row.imageUrl);
    } catch (err) {
      logger.warn(
        { err, scanId, imageUrl: row.imageUrl },
        "fridge scan object delete failed; orphan sweeper will retry",
      );
    }
  }

  return row;
}

/**
 * Periodic sweep that removes `/objects/fridge-scans/*` files that are not
 * referenced by any non-deleted `fridge_scans.imageUrl`. Catches:
 *   - storage deletes that failed during `deleteScan`
 *   - upload-then-crash gaps where the row never got inserted
 *   - rows that got soft-deleted without successful storage cleanup
 *
 * A 24h grace period prevents racing with in-flight uploads (between
 * `uploadBuffer` and the `recordScan` insert).
 */
export async function sweepOrphanedFridgeScanObjects(): Promise<{
  scanned: number;
  deleted: number;
}> {
  const storage = new ObjectStorageService();
  let files: Awaited<ReturnType<ObjectStorageService["listPrivateObjectsInSubdir"]>>;
  try {
    files = await storage.listPrivateObjectsInSubdir(FRIDGE_SCAN_OBJECT_SUBDIR);
  } catch (err) {
    logger.warn({ err }, "fridge scan orphan sweep: list failed");
    return { scanned: 0, deleted: 0 };
  }
  if (files.length === 0) return { scanned: 0, deleted: 0 };

  const rows = await db
    .select({ imageUrl: fridgeScansTable.imageUrl })
    .from(fridgeScansTable)
    .where(
      and(
        isNull(fridgeScansTable.deletedAt),
        isNotNull(fridgeScansTable.imageUrl),
      ),
    );

  const referenced = new Set<string>();
  for (const r of rows) {
    const id = extractObjectId(r.imageUrl);
    if (id) referenced.add(id);
  }

  const cutoff = Date.now() - ORPHAN_GRACE_MS;
  let deleted = 0;
  for (const f of files) {
    if (referenced.has(f.objectId)) continue;
    if (f.createdAt && f.createdAt.getTime() > cutoff) continue;
    try {
      await storage.deletePrivateObjectInSubdir(FRIDGE_SCAN_OBJECT_SUBDIR, f.objectId);
      deleted += 1;
    } catch (err) {
      logger.warn({ err, objectId: f.objectId }, "fridge scan orphan sweep: delete failed");
    }
  }

  return { scanned: files.length, deleted };
}

function extractObjectId(imageUrl: string): string | null {
  const m = /\/objects\/fridge-scans\/([^/?#]+)/.exec(imageUrl);
  return m ? (m[1] ?? null) : null;
}
