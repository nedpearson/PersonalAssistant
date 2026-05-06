import { db, reminderDeliveriesTable, appleReminderMappingsTable, remindersTable } from "@workspace/db";
import { and, eq, isNull, desc } from "drizzle-orm";
import type { Source } from "@workspace/db";

/**
 * Verifies a reminder belongs to the calling user (and isn't soft-deleted).
 * Throws if not — used to prevent cross-tenant attachment on
 * /reminders/:id/deliveries and /reminders/:id/apple-mapping.
 */
async function assertReminderOwnership(userId: string, reminderId: string) {
  const [row] = await db
    .select({ id: remindersTable.id })
    .from(remindersTable)
    .where(
      and(
        eq(remindersTable.id, reminderId),
        eq(remindersTable.userId, userId),
        isNull(remindersTable.deletedAt),
      ),
    )
    .limit(1);
  if (!row) {
    const err = new Error("Reminder not found") as Error & { status?: number };
    err.status = 404;
    throw err;
  }
}

export type DeliveryChannel =
  | "local_notification"
  | "push"
  | "apple_reminder"
  | "email"
  | "sms";

export interface RecordDeliveryData {
  reminderId: string;
  channel: DeliveryChannel;
  scheduledFor: Date;
  providerId?: string | null;
  payload?: Record<string, unknown> | null;
  source?: Source;
}

export async function recordScheduledDelivery(userId: string, data: RecordDeliveryData) {
  await assertReminderOwnership(userId, data.reminderId);
  const [row] = await db
    .insert(reminderDeliveriesTable)
    .values({
      userId,
      reminderId: data.reminderId,
      channel: data.channel,
      scheduledFor: data.scheduledFor,
      providerId: data.providerId ?? null,
      payload: data.payload ?? null,
      source: data.source ?? "siri",
      status: "scheduled",
    })
    .returning();
  return row!;
}

export async function markDelivered(userId: string, deliveryId: string) {
  const [row] = await db
    .update(reminderDeliveriesTable)
    .set({ deliveredAt: new Date(), status: "delivered" })
    .where(and(eq(reminderDeliveriesTable.userId, userId), eq(reminderDeliveriesTable.id, deliveryId)))
    .returning();
  return row ?? null;
}

export async function markFailed(userId: string, deliveryId: string, reason: string) {
  const [row] = await db
    .update(reminderDeliveriesTable)
    .set({ status: "failed", failureReason: reason })
    .where(and(eq(reminderDeliveriesTable.userId, userId), eq(reminderDeliveriesTable.id, deliveryId)))
    .returning();
  return row ?? null;
}

export async function listDeliveriesForReminder(userId: string, reminderId: string) {
  await assertReminderOwnership(userId, reminderId);
  return db
    .select()
    .from(reminderDeliveriesTable)
    .where(
      and(
        eq(reminderDeliveriesTable.userId, userId),
        eq(reminderDeliveriesTable.reminderId, reminderId),
        isNull(reminderDeliveriesTable.deletedAt),
      ),
    )
    .orderBy(desc(reminderDeliveriesTable.scheduledFor));
}

export interface UpsertAppleMappingData {
  reminderId: string;
  appleItemId: string;
  listName?: string | null;
}

export async function upsertAppleReminderMapping(userId: string, data: UpsertAppleMappingData) {
  await assertReminderOwnership(userId, data.reminderId);
  const existing = await db
    .select()
    .from(appleReminderMappingsTable)
    .where(
      and(
        eq(appleReminderMappingsTable.userId, userId),
        eq(appleReminderMappingsTable.reminderId, data.reminderId),
        isNull(appleReminderMappingsTable.deletedAt),
      ),
    )
    .limit(1);

  if (existing[0]) {
    const [row] = await db
      .update(appleReminderMappingsTable)
      .set({
        appleItemId: data.appleItemId,
        listName: data.listName ?? existing[0].listName,
        appleSyncedAt: new Date(),
      })
      .where(eq(appleReminderMappingsTable.id, existing[0].id))
      .returning();
    return row!;
  }

  const [row] = await db
    .insert(appleReminderMappingsTable)
    .values({
      userId,
      reminderId: data.reminderId,
      appleItemId: data.appleItemId,
      listName: data.listName ?? null,
      appleSyncedAt: new Date(),
      source: "siri",
      status: "active",
    })
    .returning();
  return row!;
}

export async function listAppleMappings(userId: string) {
  return db
    .select()
    .from(appleReminderMappingsTable)
    .where(and(eq(appleReminderMappingsTable.userId, userId), isNull(appleReminderMappingsTable.deletedAt)));
}
