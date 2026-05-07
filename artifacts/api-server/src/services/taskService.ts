import { db, tasksTable } from "@workspace/db";
import { eq, and, isNull, isNotNull, lte, gte, lt, desc } from "drizzle-orm";
import { scheduleNotificationSilent } from "./notifications/notificationSchedulerService";
import { recordSyncEventSilent } from "./sync/syncEventService";

export type TaskView = "today" | "upcoming" | "overdue" | "completed" | "all";

export interface ListTasksFilter {
  view?: TaskView;
  category?: string;
  priority?: number;
}

export interface CreateTaskData {
  title: string;
  description?: string;
  notes?: string;
  category?: string;
  priority?: number;
  dueAt?: Date;
  recurringRule?: Record<string, unknown>;
  linkedObjectType?: string;
  linkedObjectId?: string;
  parentTaskId?: string;
}

export interface UpdateTaskData {
  title?: string;
  description?: string | null;
  notes?: string | null;
  category?: string | null;
  priority?: number;
  dueAt?: Date | null;
  isCompleted?: boolean;
  recurringRule?: Record<string, unknown> | null;
  linkedObjectType?: string | null;
  linkedObjectId?: string | null;
  parentTaskId?: string | null;
}

export async function listTasks(userId: string, filter: ListTasksFilter = {}) {
  const now = new Date();

  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  const conditions = [
    eq(tasksTable.userId, userId),
    isNull(tasksTable.deletedAt),
  ];

  if (filter.category) conditions.push(eq(tasksTable.category, filter.category));
  if (filter.priority !== undefined) conditions.push(eq(tasksTable.priority, filter.priority));

  let rows = await db
    .select()
    .from(tasksTable)
    .where(and(...conditions))
    .orderBy(desc(tasksTable.priority), desc(tasksTable.createdAt));

  switch (filter.view) {
    case "today":
      rows = rows.filter((t) => {
        if (t.isCompleted) return false;
        if (!t.dueAt) return false;
        const d = new Date(t.dueAt);
        return d <= endOfDay;
      });
      break;
    case "upcoming":
      rows = rows.filter((t) => {
        if (t.isCompleted) return false;
        if (!t.dueAt) return false;
        const d = new Date(t.dueAt);
        return d > endOfDay;
      });
      break;
    case "overdue":
      rows = rows.filter((t) => {
        if (t.isCompleted) return false;
        if (!t.dueAt) return false;
        const d = new Date(t.dueAt);
        return d < startOfDay;
      });
      break;
    case "completed":
      rows = rows.filter((t) => t.isCompleted);
      break;
    case "all":
    default:
      break;
  }

  return rows;
}

export async function createTask(userId: string, data: CreateTaskData) {
  const [task] = await db
    .insert(tasksTable)
    .values({
      userId,
      title: data.title,
      description: data.description ?? null,
      notes: data.notes ?? null,
      category: data.category ?? null,
      priority: data.priority ?? 0,
      dueAt: data.dueAt ?? null,
      recurringRule: data.recurringRule ?? null,
      linkedObjectType: data.linkedObjectType ?? null,
      linkedObjectId: data.linkedObjectId ?? null,
      parentTaskId: data.parentTaskId ?? null,
      source: "web",
    })
    .returning();
  if (task) {
    recordSyncEventSilent({
      userId,
      objectType: "task",
      objectId: task.id,
      operation: "create",
      payload: { title: task.title, dueAt: task.dueAt?.toISOString() ?? null },
      source: task.source,
    });
    if (task.dueAt) {
      scheduleNotificationSilent({
        userId,
        category: "task_reminder",
        title: `Task: ${task.title}`,
        body: task.description ?? null,
        scheduledFor: task.dueAt,
        linkedObjectType: "task",
        linkedObjectId: task.id,
        deepLink: `lifeflow://tasks/${task.id}`,
      });
    }
  }
  return task;
}

export async function getTask(userId: string, taskId: string) {
  const [task] = await db
    .select()
    .from(tasksTable)
    .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId), isNull(tasksTable.deletedAt)));
  return task ?? null;
}

export async function updateTask(userId: string, taskId: string, data: UpdateTaskData) {
  const now = new Date();
  const updateData: Partial<typeof tasksTable.$inferInsert> = { updatedAt: now };

  if (data.title !== undefined) updateData.title = data.title;
  if (data.description !== undefined) updateData.description = data.description ?? null;
  if (data.notes !== undefined) updateData.notes = data.notes ?? null;
  if (data.category !== undefined) updateData.category = data.category ?? null;
  if (data.priority !== undefined) updateData.priority = data.priority;
  if ("dueAt" in data) updateData.dueAt = data.dueAt ?? null;
  if ("recurringRule" in data) updateData.recurringRule = data.recurringRule ?? null;
  if ("linkedObjectType" in data) updateData.linkedObjectType = data.linkedObjectType ?? null;
  if ("linkedObjectId" in data) updateData.linkedObjectId = data.linkedObjectId ?? null;
  if ("parentTaskId" in data) updateData.parentTaskId = data.parentTaskId ?? null;
  if (data.isCompleted !== undefined) {
    updateData.isCompleted = data.isCompleted;
    updateData.completedAt = data.isCompleted ? now : null;
    updateData.status = data.isCompleted ? "active" : "active";
  }

  const [updated] = await db
    .update(tasksTable)
    .set(updateData)
    .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId), isNull(tasksTable.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function deleteTask(userId: string, taskId: string) {
  const [deleted] = await db
    .update(tasksTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(tasksTable.id, taskId), eq(tasksTable.userId, userId), isNull(tasksTable.deletedAt)))
    .returning();
  return deleted ?? null;
}

export async function completeTask(userId: string, taskId: string) {
  return updateTask(userId, taskId, { isCompleted: true });
}

export async function uncompleteTask(userId: string, taskId: string) {
  return updateTask(userId, taskId, { isCompleted: false });
}

import { sql } from "drizzle-orm";

export async function findTaskByTitle(userId: string, title: string) {
  const norm = title.trim().toLowerCase();
  if (!norm) return [];
  return db
    .select()
    .from(tasksTable)
    .where(
      and(
        eq(tasksTable.userId, userId),
        isNull(tasksTable.deletedAt),
        eq(tasksTable.isCompleted, false),
        sql`lower(${tasksTable.title}) like ${`%${norm}%`}`,
      ),
    )
    .orderBy(desc(tasksTable.createdAt))
    .limit(5);
}

export async function completeTaskByTitle(
  userId: string,
  title: string,
): Promise<{ status: "matched" | "ambiguous" | "not_found"; matched?: typeof tasksTable.$inferSelect; candidates?: (typeof tasksTable.$inferSelect)[] }> {
  const matches = await findTaskByTitle(userId, title);
  if (matches.length === 0) return { status: "not_found" };
  const norm = title.trim().toLowerCase();
  const exact = matches.find((m) => m.title.toLowerCase() === norm);
  if (exact || matches.length === 1) {
    const target = exact ?? matches[0];
    const updated = await completeTask(userId, target.id);
    return { status: "matched", matched: updated ?? target };
  }
  return { status: "ambiguous", candidates: matches };
}
