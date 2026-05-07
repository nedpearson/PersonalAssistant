import {
  db,
  syncEventsTable,
  voiceCapturesTable,
  tasksTable,
  calendarEventsTable,
  doordashOrderDraftsTable,
  navigationHistoryTable,
  notificationsTable,
} from "@workspace/db";
import type { Source } from "@workspace/db";
import { and, eq, desc, gt, lt, sql, max } from "drizzle-orm";
import { logger } from "../../lib/logger";

export interface RecordSyncEventInput {
  userId: string;
  objectType: string;
  objectId: string;
  operation: "create" | "update" | "delete" | "deliver";
  payload?: Record<string, unknown> | null;
  source?: Source;
  fromSyncVersion?: number | null;
  toSyncVersion?: number;
  deviceId?: string | null;
}

export async function recordSyncEvent(input: RecordSyncEventInput) {
  try {
    const [row] = await db
      .insert(syncEventsTable)
      .values({
        userId: input.userId,
        objectType: input.objectType,
        objectId: input.objectId,
        operation: input.operation,
        payload: input.payload ?? null,
        fromSyncVersion: input.fromSyncVersion ?? null,
        toSyncVersion: input.toSyncVersion ?? 1,
        source: input.source ?? "system",
        deviceId: input.deviceId ?? null,
      })
      .returning();
    return row!;
  } catch (err) {
    logger.warn({ err, objectType: input.objectType, objectId: input.objectId }, "recordSyncEvent failed");
    return null;
  }
}

/** Fire-and-forget — never throws to the caller. */
export function recordSyncEventSilent(input: RecordSyncEventInput) {
  void recordSyncEvent(input).catch(() => undefined);
}

/**
 * Hard-DELETE sync_events older than `olderThanDays`. The table is
 * high-write and payloads can contain PII (titles, transcripts, addresses),
 * so we cap retention at the server side rather than letting it grow
 * unbounded. Returns the number of rows deleted.
 */
export async function cleanupOldSyncEvents(
  olderThanDays = 30,
): Promise<{ deleted: number }> {
  const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
  const rows = await db
    .delete(syncEventsTable)
    .where(lt(syncEventsTable.appliedAt, cutoff))
    .returning({ id: syncEventsTable.id });
  return { deleted: rows.length };
}

export interface ListActivityOptions {
  limit?: number;
  since?: Date;
  source?: Source;
  objectType?: string;
}

export async function listActivity(userId: string, opts: ListActivityOptions = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const conds = [eq(syncEventsTable.userId, userId)];
  if (opts.since) conds.push(gt(syncEventsTable.appliedAt, opts.since));
  if (opts.source) conds.push(eq(syncEventsTable.source, opts.source));
  if (opts.objectType) conds.push(eq(syncEventsTable.objectType, opts.objectType));
  return db
    .select()
    .from(syncEventsTable)
    .where(and(...conds))
    .orderBy(desc(syncEventsTable.appliedAt))
    .limit(limit);
}

export interface SyncStatus {
  serverTime: string;
  lastEventAt: string | null;
  totalEvents: number;
  perDomain: {
    tasks: string | null;
    events: string | null;
    doordash: string | null;
    navigation: string | null;
    voice: string | null;
    notifications: string | null;
  };
  perSource: Record<string, number>;
}

export async function getSyncStatus(userId: string): Promise<SyncStatus> {
  const [
    [latest],
    [taskTouch],
    [eventTouch],
    [ddTouch],
    [navTouch],
    [voiceTouch],
    [notifTouch],
    perSourceRows,
    [totalRow],
  ] = await Promise.all([
    db
      .select({ at: max(syncEventsTable.appliedAt) })
      .from(syncEventsTable)
      .where(eq(syncEventsTable.userId, userId)),
    db.select({ at: max(tasksTable.updatedAt) }).from(tasksTable).where(eq(tasksTable.userId, userId)),
    db
      .select({ at: max(calendarEventsTable.updatedAt) })
      .from(calendarEventsTable)
      .where(eq(calendarEventsTable.userId, userId)),
    db
      .select({ at: max(doordashOrderDraftsTable.updatedAt) })
      .from(doordashOrderDraftsTable)
      .where(eq(doordashOrderDraftsTable.userId, userId)),
    db
      .select({ at: max(navigationHistoryTable.createdAt) })
      .from(navigationHistoryTable)
      .where(eq(navigationHistoryTable.userId, userId)),
    db
      .select({ at: max(voiceCapturesTable.createdAt) })
      .from(voiceCapturesTable)
      .where(eq(voiceCapturesTable.userId, userId)),
    db
      .select({ at: max(notificationsTable.updatedAt) })
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, userId)),
    db
      .select({ source: syncEventsTable.source, c: sql<number>`count(*)::int` })
      .from(syncEventsTable)
      .where(eq(syncEventsTable.userId, userId))
      .groupBy(syncEventsTable.source),
    db
      .select({ c: sql<number>`count(*)::int` })
      .from(syncEventsTable)
      .where(eq(syncEventsTable.userId, userId)),
  ]);

  const perSource: Record<string, number> = {};
  for (const r of perSourceRows) perSource[r.source] = Number(r.c);

  const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
  return {
    serverTime: new Date().toISOString(),
    lastEventAt: iso(latest?.at as Date | null),
    totalEvents: Number(totalRow?.c ?? 0),
    perDomain: {
      tasks: iso(taskTouch?.at as Date | null),
      events: iso(eventTouch?.at as Date | null),
      doordash: iso(ddTouch?.at as Date | null),
      navigation: iso(navTouch?.at as Date | null),
      voice: iso(voiceTouch?.at as Date | null),
      notifications: iso(notifTouch?.at as Date | null),
    },
    perSource,
  };
}
