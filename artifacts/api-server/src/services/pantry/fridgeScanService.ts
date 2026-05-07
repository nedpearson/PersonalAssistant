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
import { and, desc, eq, isNull } from "drizzle-orm";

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

  return {
    scan,
    detectedItems: detectedRows,
    pantryItemsUpserted: upserted,
    pantryItemsSkipped: skipped,
    thresholdUsed: AUTO_ADD_CONFIDENCE_THRESHOLD,
  };
}

/**
 * Find an existing pantry item by normalized name; if found, ADD the new
 * estimated quantity to the existing one (a fridge re-scan should not destroy
 * a prior stock count). If not found, insert a fresh row. Returns the
 * pantry_item id for traceability.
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
  const existing = await db
    .select()
    .from(pantryItemsTable)
    .where(and(eq(pantryItemsTable.userId, userId), isNull(pantryItemsTable.deletedAt)));
  const match = existing.find((p) => normalizeName(p.name) === norm);
  if (match) {
    const newQty = (match.quantity ?? 0) + (input.quantity ?? 1);
    await db
      .update(pantryItemsTable)
      .set({
        quantity: newQty,
        unit: match.unit ?? input.unit ?? null,
        category: match.category ?? input.category ?? null,
        source: input.source,
      })
      .where(eq(pantryItemsTable.id, match.id));
    return match.id;
  }
  const [created] = await db
    .insert(pantryItemsTable)
    .values({
      userId,
      name: input.name,
      category: input.category,
      quantity: input.quantity,
      unit: input.unit,
      source: input.source,
    })
    .returning();
  if (!created) throw new Error("failed to insert pantry_item");
  return created.id;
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
