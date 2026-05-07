import { and, eq, isNull, sql } from "drizzle-orm";
import { db, doordashOrderDraftsTable } from "@workspace/db";
import {
  listLearned,
  upsertLearned,
  deleteLearnedByKey,
  type LearnedSource,
} from "./learnedPreferenceService";

export const PANTRY_STAPLE_CATEGORY = "pantry_staple";
export const PANTRY_STAPLE_QTY_CATEGORY = "pantry_staple_qty";

type Source = "web" | "mobile" | "siri" | "ai" | "google" | "doordash" | "system";

/**
 * Normalize an ingredient name to the dedupe key used for pantry-staple
 * learned facts. Mirrors the casing/whitespace rules used elsewhere when
 * comparing missing-ingredient names client-side (lowercase + collapse
 * non-alphanumerics to single spaces + trim).
 */
export function normalizeStapleName(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 64);
}

export interface PantryStaple {
  name: string;
  label: string;
  occurrences: number;
  lastQuantity: number | null;
  lastUnit: string | null;
}

interface StapleQuantityMemory {
  quantity: number;
  unit: string | null;
}

/**
 * Fetch all remembered (quantity, unit) values for the user's pantry staples,
 * keyed by normalized staple name. We persist these in the learned-preferences
 * store under a dedicated category so they show up on the Memory page and can
 * be cleared independently from the staple itself.
 */
async function listStapleQuantityMemoryMap(
  userId: string,
): Promise<Map<string, StapleQuantityMemory>> {
  const rows = await listLearned(userId, { category: PANTRY_STAPLE_QTY_CATEGORY });
  const map = new Map<string, StapleQuantityMemory>();
  for (const r of rows) {
    if (r.category !== PANTRY_STAPLE_QTY_CATEGORY) continue;
    const value = r.value.value;
    if (!value || typeof value !== "object") continue;
    const v = value as { quantity?: unknown; unit?: unknown };
    const qty = typeof v.quantity === "number" && Number.isFinite(v.quantity) && v.quantity > 0
      ? v.quantity
      : null;
    if (qty == null) continue;
    const unit = typeof v.unit === "string" && v.unit.trim().length > 0 ? v.unit : null;
    map.set(r.key, { quantity: qty, unit });
  }
  return map;
}

/**
 * Return the user's learned pantry staples — ingredients they have repeatedly
 * unchecked when previewing missing items for a recipe. The `name` field is
 * the normalized form (used to match against missing-ingredient names); the
 * `label` is the original-cased name we last saw (used to display "you
 * usually have this" hints in the UI).
 */
export async function listPantryStaples(userId: string): Promise<PantryStaple[]> {
  const [rows, qtyMap] = await Promise.all([
    listLearned(userId, { category: PANTRY_STAPLE_CATEGORY }),
    listStapleQuantityMemoryMap(userId),
  ]);
  return rows
    .filter((r) => r.category === PANTRY_STAPLE_CATEGORY)
    .map((r) => {
      const value = r.value.value;
      const label =
        r.value.label ??
        (typeof value === "string" && value.length > 0 ? value : r.key);
      const remembered = qtyMap.get(r.key) ?? null;
      return {
        name: r.key,
        label,
        occurrences: r.value.occurrences,
        lastQuantity: remembered?.quantity ?? null,
        lastUnit: remembered?.unit ?? null,
      };
    });
}

/**
 * Remember the quantity + unit a user accepted when un-skipping a staple, so
 * the inline editor can pre-fill them next time. Fire-and-forget — never
 * block or fail the user's "add to draft" request just because learning hit
 * a snag.
 */
export async function recordStapleQuantity(
  userId: string,
  name: string,
  quantity: number,
  unit: string | null | undefined,
  opts: { rowSource?: Source } = {},
): Promise<void> {
  const norm = normalizeStapleName(name);
  if (!norm) return;
  if (!Number.isFinite(quantity) || quantity <= 0) return;
  const trimmedUnit = typeof unit === "string" ? unit.trim().slice(0, 32) : "";
  const value = { quantity, unit: trimmedUnit.length > 0 ? trimmedUnit : null };
  try {
    await upsertLearned(userId, {
      category: PANTRY_STAPLE_QTY_CATEGORY,
      key: norm,
      value,
      label: name.trim(),
      source: "explicit",
      confidence: 0.9,
      rowSource: opts.rowSource ?? "system",
    });
  } catch {
    // Learning must never break the user's request.
  }
}

/**
 * Forget any remembered (quantity, unit) for a staple. Called when the user
 * clears the staple itself so the two pieces of memory stay consistent.
 */
export async function forgetStapleQuantity(
  userId: string,
  name: string,
): Promise<void> {
  const norm = normalizeStapleName(name);
  if (!norm) return;
  try {
    await deleteLearnedByKey(userId, PANTRY_STAPLE_QTY_CATEGORY, norm);
  } catch {
    // best-effort cleanup
  }
}

/**
 * Record one or more ingredient names as learned pantry staples. Fire-and-
 * forget: any error is swallowed so a learning hiccup never breaks the
 * user's main "send to groceries" flow.
 */
export async function recordPantryStaples(
  userId: string,
  names: string[],
  opts: { source?: LearnedSource; rowSource?: Source } = {},
): Promise<void> {
  const seen = new Set<string>();
  for (const raw of names) {
    const norm = normalizeStapleName(raw);
    if (!norm) continue;
    if (seen.has(norm)) continue;
    seen.add(norm);
    try {
      await upsertLearned(userId, {
        category: PANTRY_STAPLE_CATEGORY,
        key: norm,
        value: raw.trim(),
        label: raw.trim(),
        source: opts.source ?? "inferred",
        confidence: 0.7,
        rowSource: opts.rowSource ?? "system",
      });
    } catch {
      // Learning must never break the user's request.
    }
  }
}

export async function forgetPantryStaple(userId: string, name: string): Promise<boolean> {
  const norm = normalizeStapleName(name);
  if (!norm) return false;
  return deleteLearnedByKey(userId, PANTRY_STAPLE_CATEGORY, norm);
}

/**
 * After a user un-marks a pantry staple, scrub the matching name from any
 * still-active (non-deleted) DoorDash drafts' `skippedStaples` so the
 * "you usually have this — skipped" chip disappears immediately for the
 * user instead of lingering until a future draft is generated.
 */
export async function clearSkippedStapleFromActiveDrafts(
  userId: string,
  name: string,
): Promise<void> {
  const norm = normalizeStapleName(name);
  if (!norm) return;
  try {
    await db
      .update(doordashOrderDraftsTable)
      .set({
        skippedStaples: sql`(
          select coalesce(jsonb_agg(elem), '[]'::jsonb)
          from jsonb_array_elements(${doordashOrderDraftsTable.skippedStaples}::jsonb) elem
          where lower(regexp_replace(trim(elem #>> '{}'), '[^a-z0-9]+', ' ', 'g')) <> ${norm}
        )`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(doordashOrderDraftsTable.userId, userId),
          isNull(doordashOrderDraftsTable.deletedAt),
          sql`${doordashOrderDraftsTable.skippedStaples} is not null`,
        ),
      );
  } catch {
    // best-effort cleanup — never block the un-mark request
  }
}
