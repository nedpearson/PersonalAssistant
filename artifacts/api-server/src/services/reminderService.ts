import { db, remindersTable } from "@workspace/db";
import { eq, and, isNull, desc } from "drizzle-orm";

export interface ListRemindersFilter {
  taskId?: string;
  linkedObjectType?: string;
  linkedObjectId?: string;
  status?: string;
}

export interface CreateReminderData {
  taskId?: string;
  linkedObjectType?: string;
  linkedObjectId?: string;
  title: string;
  message?: string;
  remindAt: Date;
  repeatRule?: string;
}

export interface UpdateReminderData {
  title?: string;
  message?: string | null;
  remindAt?: Date;
  repeatRule?: string | null;
  taskId?: string | null;
  linkedObjectType?: string | null;
  linkedObjectId?: string | null;
}

export async function listReminders(userId: string, filter: ListRemindersFilter = {}) {
  const conditions = [
    eq(remindersTable.userId, userId),
    isNull(remindersTable.deletedAt),
  ];

  if (filter.taskId) conditions.push(eq(remindersTable.taskId, filter.taskId));
  if (filter.linkedObjectType) conditions.push(eq(remindersTable.linkedObjectType, filter.linkedObjectType));
  if (filter.linkedObjectId) conditions.push(eq(remindersTable.linkedObjectId, filter.linkedObjectId));
  if (filter.status) conditions.push(eq(remindersTable.status, filter.status));

  return db
    .select()
    .from(remindersTable)
    .where(and(...conditions))
    .orderBy(desc(remindersTable.remindAt));
}

export async function createReminder(userId: string, data: CreateReminderData) {
  const [reminder] = await db
    .insert(remindersTable)
    .values({
      userId,
      taskId: data.taskId ?? null,
      linkedObjectType: data.linkedObjectType ?? null,
      linkedObjectId: data.linkedObjectId ?? null,
      title: data.title,
      message: data.message ?? null,
      remindAt: data.remindAt,
      repeatRule: data.repeatRule ?? null,
      source: "web",
    })
    .returning();
  return reminder;
}

export async function getReminder(userId: string, reminderId: string) {
  const [reminder] = await db
    .select()
    .from(remindersTable)
    .where(and(eq(remindersTable.id, reminderId), eq(remindersTable.userId, userId), isNull(remindersTable.deletedAt)));
  return reminder ?? null;
}

export async function updateReminder(userId: string, reminderId: string, data: UpdateReminderData) {
  const updateData: Partial<typeof remindersTable.$inferInsert> = { updatedAt: new Date() };

  if (data.title !== undefined) updateData.title = data.title;
  if (data.message !== undefined) updateData.message = data.message ?? null;
  if (data.remindAt !== undefined) updateData.remindAt = data.remindAt;
  if ("repeatRule" in data) updateData.repeatRule = data.repeatRule ?? null;
  if ("taskId" in data) updateData.taskId = data.taskId ?? null;
  if ("linkedObjectType" in data) updateData.linkedObjectType = data.linkedObjectType ?? null;
  if ("linkedObjectId" in data) updateData.linkedObjectId = data.linkedObjectId ?? null;

  const [updated] = await db
    .update(remindersTable)
    .set(updateData)
    .where(and(eq(remindersTable.id, reminderId), eq(remindersTable.userId, userId), isNull(remindersTable.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function deleteReminder(userId: string, reminderId: string) {
  const [deleted] = await db
    .update(remindersTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(remindersTable.id, reminderId), eq(remindersTable.userId, userId), isNull(remindersTable.deletedAt)))
    .returning();
  return deleted ?? null;
}

export async function dismissReminder(userId: string, reminderId: string) {
  const [dismissed] = await db
    .update(remindersTable)
    .set({
      status: "dismissed",
      deliveredAt: new Date(),
      notificationSent: true,
      updatedAt: new Date(),
    })
    .where(and(eq(remindersTable.id, reminderId), eq(remindersTable.userId, userId), isNull(remindersTable.deletedAt)))
    .returning();
  return dismissed ?? null;
}
