import { and, eq, isNull, sql } from "drizzle-orm";
import { db, userPreferencesTable } from "@workspace/db";
type Source = "web" | "mobile" | "siri" | "ai" | "google" | "doordash" | "system";

export const LEARNED_NAMESPACE = "learned";

export type LearnedSource = "voice" | "explicit" | "inferred";

export interface LearnedValue {
  value: unknown;
  source: LearnedSource;
  confidence: number;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  evidence?: string[];
  label?: string;
}

export interface LearnedPreference {
  id: string;
  category: string;
  key: string;
  value: LearnedValue;
  updatedAt: Date;
  createdAt: Date;
}

function rowToLearned(row: typeof userPreferencesTable.$inferSelect): LearnedPreference {
  const [category, ...keyParts] = row.key.split(":");
  const v = (row.value ?? {}) as Partial<LearnedValue>;
  return {
    id: row.id,
    category: category ?? "misc",
    key: keyParts.join(":") || row.key,
    value: {
      value: v.value ?? row.valueText ?? null,
      source: (v.source as LearnedSource) ?? "inferred",
      confidence: typeof v.confidence === "number" ? v.confidence : 0.5,
      occurrences: typeof v.occurrences === "number" ? v.occurrences : 1,
      firstSeenAt: v.firstSeenAt ?? row.createdAt.toISOString(),
      lastSeenAt: v.lastSeenAt ?? row.updatedAt.toISOString(),
      evidence: Array.isArray(v.evidence) ? v.evidence.slice(0, 5) : undefined,
      label: typeof v.label === "string" ? v.label : undefined,
    },
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function listLearned(
  userId: string,
  opts: { category?: string } = {},
): Promise<LearnedPreference[]> {
  const where = [
    eq(userPreferencesTable.userId, userId),
    eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
    isNull(userPreferencesTable.deletedAt),
  ];
  if (opts.category) {
    where.push(sql`${userPreferencesTable.key} LIKE ${opts.category + ":%"}`);
  }
  const rows = await db
    .select()
    .from(userPreferencesTable)
    .where(and(...where))
    .orderBy(sql`${userPreferencesTable.updatedAt} DESC`)
    .limit(500);
  return rows.map(rowToLearned);
}

export async function getLearnedById(
  userId: string,
  id: string,
): Promise<LearnedPreference | null> {
  const [row] = await db
    .select()
    .from(userPreferencesTable)
    .where(
      and(
        eq(userPreferencesTable.id, id),
        eq(userPreferencesTable.userId, userId),
        eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
        isNull(userPreferencesTable.deletedAt),
      ),
    );
  return row ? rowToLearned(row) : null;
}

export interface UpsertLearnedInput {
  category: string;
  key: string;
  value: unknown;
  label?: string;
  source: LearnedSource;
  confidence?: number;
  evidence?: string[];
  rowSource?: Source;
}

/**
 * Upsert a learned preference. If a row already exists for (category,key),
 * occurrences is incremented, lastSeenAt is bumped, value is replaced,
 * confidence is taken as max(existing, incoming).
 */
export async function upsertLearned(
  userId: string,
  input: UpsertLearnedInput,
): Promise<LearnedPreference> {
  const composedKey = `${input.category}:${input.key}`.slice(0, 96);
  const now = new Date();
  const nowIso = now.toISOString();

  const [existing] = await db
    .select()
    .from(userPreferencesTable)
    .where(
      and(
        eq(userPreferencesTable.userId, userId),
        eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
        eq(userPreferencesTable.key, composedKey),
        isNull(userPreferencesTable.deletedAt),
      ),
    );

  if (existing) {
    const prev = (existing.value ?? {}) as Partial<LearnedValue>;
    const merged: LearnedValue = {
      value: input.value,
      source: input.source,
      confidence: Math.max(prev.confidence ?? 0, input.confidence ?? 0.6),
      occurrences: (prev.occurrences ?? 0) + 1,
      firstSeenAt: prev.firstSeenAt ?? nowIso,
      lastSeenAt: nowIso,
      evidence: input.evidence ?? prev.evidence,
      label: input.label ?? prev.label,
    };
    const [row] = await db
      .update(userPreferencesTable)
      .set({
        value: merged,
        valueText: typeof input.value === "string" ? input.value : null,
        source: input.rowSource ?? existing.source,
        syncVersion: sql`${userPreferencesTable.syncVersion} + 1`,
      })
      .where(eq(userPreferencesTable.id, existing.id))
      .returning();
    return rowToLearned(row);
  }

  const fresh: LearnedValue = {
    value: input.value,
    source: input.source,
    confidence: input.confidence ?? 0.6,
    occurrences: 1,
    firstSeenAt: nowIso,
    lastSeenAt: nowIso,
    evidence: input.evidence,
    label: input.label,
  };
  const [row] = await db
    .insert(userPreferencesTable)
    .values({
      userId,
      namespace: LEARNED_NAMESPACE,
      key: composedKey,
      value: fresh,
      valueText: typeof input.value === "string" ? input.value : null,
      source: input.rowSource ?? "system",
    })
    .returning();
  return rowToLearned(row);
}

export interface UpdateLearnedInput {
  value?: unknown;
  label?: string;
  confidence?: number;
}

export async function updateLearned(
  userId: string,
  id: string,
  patch: UpdateLearnedInput,
): Promise<LearnedPreference | null> {
  const current = await getLearnedById(userId, id);
  if (!current) return null;
  const merged: LearnedValue = {
    ...current.value,
    value: patch.value !== undefined ? patch.value : current.value.value,
    label: patch.label !== undefined ? patch.label : current.value.label,
    confidence: patch.confidence !== undefined ? patch.confidence : current.value.confidence,
    source: "explicit",
    lastSeenAt: new Date().toISOString(),
  };
  const [row] = await db
    .update(userPreferencesTable)
    .set({
      value: merged,
      valueText: typeof merged.value === "string" ? merged.value : null,
      syncVersion: sql`${userPreferencesTable.syncVersion} + 1`,
    })
    .where(
      and(
        eq(userPreferencesTable.id, id),
        eq(userPreferencesTable.userId, userId),
        eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
      ),
    )
    .returning();
  return row ? rowToLearned(row) : null;
}

export async function deleteLearned(userId: string, id: string): Promise<boolean> {
  const [row] = await db
    .update(userPreferencesTable)
    .set({
      deletedAt: new Date(),
      status: "deleted",
      syncVersion: sql`${userPreferencesTable.syncVersion} + 1`,
    })
    .where(
      and(
        eq(userPreferencesTable.id, id),
        eq(userPreferencesTable.userId, userId),
        eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
        isNull(userPreferencesTable.deletedAt),
      ),
    )
    .returning({ id: userPreferencesTable.id });
  return !!row;
}

export async function deleteLearnedByKey(
  userId: string,
  category: string,
  key: string,
): Promise<boolean> {
  const composedKey = `${category}:${key}`.slice(0, 96);
  const [row] = await db
    .update(userPreferencesTable)
    .set({
      deletedAt: new Date(),
      status: "deleted",
      syncVersion: sql`${userPreferencesTable.syncVersion} + 1`,
    })
    .where(
      and(
        eq(userPreferencesTable.userId, userId),
        eq(userPreferencesTable.namespace, LEARNED_NAMESPACE),
        eq(userPreferencesTable.key, composedKey),
        isNull(userPreferencesTable.deletedAt),
      ),
    )
    .returning({ id: userPreferencesTable.id });
  return !!row;
}

/**
 * Lightweight observation hook for upstream services. Fire-and-forget on the
 * caller's side — never throws (logs and swallows). Used by parser/order
 * services to silently bump confidence when a pattern recurs.
 */
export async function recordObservation(
  userId: string,
  input: UpsertLearnedInput,
): Promise<void> {
  try {
    await upsertLearned(userId, input);
  } catch {
    // intentionally silent — learning must never break the user's request
  }
}
