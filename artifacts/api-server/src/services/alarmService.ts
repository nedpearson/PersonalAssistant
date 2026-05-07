import { db, alarmsTable } from "@workspace/db";
import { and, eq, isNull, desc } from "drizzle-orm";
import type { Source } from "@workspace/db";
import { scheduleNotificationSilent, cancelByLink } from "./notifications/notificationSchedulerService";
import { recordSyncEventSilent } from "./sync/syncEventService";

export interface CreateAlarmData {
  label: string;
  triggerAt: Date;
  repeat?: { weekdays?: number[]; timeOfDay?: string; timezone?: string } | null;
  sound?: string | null;
  snoozeMinutes?: number;
  source?: Source;
}

export async function createAlarm(userId: string, data: CreateAlarmData) {
  const [row] = await db
    .insert(alarmsTable)
    .values({
      userId,
      label: data.label,
      triggerAt: data.triggerAt,
      repeat: data.repeat ?? null,
      sound: data.sound ?? null,
      snoozeMinutes: data.snoozeMinutes ?? 9,
      source: data.source ?? "siri",
      status: "scheduled",
    })
    .returning();
  if (row) {
    scheduleNotificationSilent({
      userId,
      category: "alarm",
      title: `Alarm: ${row.label}`,
      scheduledFor: row.triggerAt,
      linkedObjectType: "alarm",
      linkedObjectId: row.id,
      deepLink: `lifeflow://alarms/${row.id}`,
      source: row.source,
    });
    recordSyncEventSilent({
      userId,
      objectType: "alarm",
      objectId: row.id,
      operation: "create",
      payload: { label: row.label, triggerAt: row.triggerAt.toISOString() },
      source: row.source,
    });
  }
  return row!;
}

export async function deleteAlarmCascade(userId: string, id: string) {
  await cancelByLink(userId, "alarm", id, "alarm");
  recordSyncEventSilent({ userId, objectType: "alarm", objectId: id, operation: "delete" });
}

export async function listAlarms(userId: string) {
  return db
    .select()
    .from(alarmsTable)
    .where(and(eq(alarmsTable.userId, userId), isNull(alarmsTable.deletedAt)))
    .orderBy(desc(alarmsTable.triggerAt));
}

export async function getAlarm(userId: string, id: string) {
  const [row] = await db
    .select()
    .from(alarmsTable)
    .where(and(eq(alarmsTable.userId, userId), eq(alarmsTable.id, id), isNull(alarmsTable.deletedAt)))
    .limit(1);
  return row ?? null;
}

export async function setAlarmEnabled(userId: string, id: string, enabled: boolean) {
  const [row] = await db
    .update(alarmsTable)
    .set({ enabled, status: enabled ? "scheduled" : "canceled" })
    .where(and(eq(alarmsTable.userId, userId), eq(alarmsTable.id, id)))
    .returning();
  return row ?? null;
}

export async function setAlarmNativeBinding(
  userId: string,
  id: string,
  binding: { nativeId: string | null; nativeKind: "alarmkit" | "notification" | null },
) {
  const [row] = await db
    .update(alarmsTable)
    .set({ nativeId: binding.nativeId, nativeKind: binding.nativeKind })
    .where(and(eq(alarmsTable.userId, userId), eq(alarmsTable.id, id)))
    .returning();
  return row ?? null;
}

export async function deleteAlarm(userId: string, id: string) {
  await db
    .update(alarmsTable)
    .set({ deletedAt: new Date(), status: "canceled" })
    .where(and(eq(alarmsTable.userId, userId), eq(alarmsTable.id, id)));
}
