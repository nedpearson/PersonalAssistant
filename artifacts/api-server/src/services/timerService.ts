import { db, timersTable } from "@workspace/db";
import { and, eq, isNull, desc } from "drizzle-orm";
import type { Source } from "@workspace/db";
import { scheduleNotificationSilent } from "./notifications/notificationSchedulerService";
import { recordSyncEventSilent } from "./sync/syncEventService";

export interface CreateTimerData {
  label?: string | null;
  durationSeconds: number;
  source?: Source;
}

export async function createTimer(userId: string, data: CreateTimerData) {
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + data.durationSeconds * 1000);
  const [row] = await db
    .insert(timersTable)
    .values({
      userId,
      label: data.label ?? null,
      durationSeconds: data.durationSeconds,
      startedAt,
      expiresAt,
      source: data.source ?? "siri",
      status: "running",
    })
    .returning();
  if (row) {
    scheduleNotificationSilent({
      userId,
      category: "timer",
      title: row.label ? `Timer: ${row.label}` : `Timer (${row.durationSeconds}s)`,
      scheduledFor: row.expiresAt,
      linkedObjectType: "timer",
      linkedObjectId: row.id,
      deepLink: `lifeflow://timers/${row.id}`,
      source: row.source,
    });
    recordSyncEventSilent({
      userId,
      objectType: "timer",
      objectId: row.id,
      operation: "create",
      payload: { label: row.label, expiresAt: row.expiresAt.toISOString() },
      source: row.source,
    });
  }
  return row!;
}

export async function listTimers(userId: string) {
  return db
    .select()
    .from(timersTable)
    .where(and(eq(timersTable.userId, userId), isNull(timersTable.deletedAt)))
    .orderBy(desc(timersTable.expiresAt));
}

export async function getTimer(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(timersTable)
    .where(and(eq(timersTable.userId, userId), eq(timersTable.id, id), isNull(timersTable.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function cancelTimer(userId: string, id: string) {
  await db
    .update(timersTable)
    .set({ deletedAt: new Date(), status: "canceled" })
    .where(and(eq(timersTable.userId, userId), eq(timersTable.id, id)));
}

export async function completeTimer(userId: string, id: string) {
  const [row] = await db
    .update(timersTable)
    .set({ status: "completed" })
    .where(and(eq(timersTable.userId, userId), eq(timersTable.id, id)))
    .returning();
  return row ?? null;
}

export async function setTimerNativeBinding(
  userId: string,
  id: string,
  binding: { nativeId: string | null; nativeKind: "alarmkit" | "notification" | null },
) {
  const [row] = await db
    .update(timersTable)
    .set({ nativeId: binding.nativeId, nativeKind: binding.nativeKind })
    .where(and(eq(timersTable.userId, userId), eq(timersTable.id, id)))
    .returning();
  return row ?? null;
}
