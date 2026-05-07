import { db, notificationsTable } from "@workspace/db";
import type { Source } from "@workspace/db";
import { and, eq, isNull, lte, desc, sql, count, or } from "drizzle-orm";
import { logger } from "../../lib/logger";

export const NOTIFICATION_CATEGORIES = [
  "task_reminder",
  "calendar_reminder",
  "alarm",
  "timer",
  "grocery_reminder",
  "meal_prep",
  "kid_reminder",
  "doordash_draft",
  "doordash_checkout",
  "leave_for_event",
  "navigation_reminder",
  "daily_briefing",
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface ScheduleNotificationInput {
  userId: string;
  category: NotificationCategory;
  title: string;
  body?: string | null;
  scheduledFor: Date;
  linkedObjectType?: string | null;
  linkedObjectId?: string | null;
  deepLink?: string | null;
  source?: Source;
  metadata?: Record<string, unknown> | null;
}

/**
 * Idempotent: dedupes by (userId, category, linkedObjectType, linkedObjectId)
 * when a linked object is provided. If a row exists, updates scheduledFor + body.
 * Returns the row.
 */
export async function scheduleNotification(input: ScheduleNotificationInput) {
  const scheduledForIso = input.scheduledFor.toISOString();
  const metadata = {
    ...(input.metadata ?? {}),
    scheduledFor: scheduledForIso,
  };

  if (input.linkedObjectType && input.linkedObjectId) {
    const [existing] = await db
      .select()
      .from(notificationsTable)
      .where(
        and(
          eq(notificationsTable.userId, input.userId),
          eq(notificationsTable.category, input.category),
          eq(notificationsTable.linkedObjectType, input.linkedObjectType),
          eq(notificationsTable.linkedObjectId, input.linkedObjectId),
          isNull(notificationsTable.deletedAt),
          isNull(notificationsTable.sentAt),
        ),
      )
      .limit(1);
    if (existing) {
      const [updated] = await db
        .update(notificationsTable)
        .set({
          title: input.title,
          body: input.body ?? null,
          deepLink: input.deepLink ?? existing.deepLink,
          metadata,
          updatedAt: new Date(),
        })
        .where(eq(notificationsTable.id, existing.id))
        .returning();
      return updated!;
    }
  }

  const [row] = await db
    .insert(notificationsTable)
    .values({
      userId: input.userId,
      title: input.title,
      body: input.body ?? null,
      category: input.category,
      linkedObjectType: input.linkedObjectType ?? null,
      linkedObjectId: input.linkedObjectId ?? null,
      deepLink: input.deepLink ?? null,
      source: input.source ?? "system",
      metadata,
    })
    .returning();
  return row!;
}

/** Fire-and-forget wrapper that swallows errors. Use for hooks that must never break the caller. */
export function scheduleNotificationSilent(input: ScheduleNotificationInput) {
  void scheduleNotification(input).catch((err) => {
    logger.warn({ err, category: input.category, userId: input.userId }, "scheduleNotification failed");
  });
}

export async function cancelByLink(
  userId: string,
  linkedObjectType: string,
  linkedObjectId: string,
  category?: NotificationCategory,
) {
  const conds = [
    eq(notificationsTable.userId, userId),
    eq(notificationsTable.linkedObjectType, linkedObjectType),
    eq(notificationsTable.linkedObjectId, linkedObjectId),
    isNull(notificationsTable.deletedAt),
  ];
  if (category) conds.push(eq(notificationsTable.category, category));
  const rows = await db
    .update(notificationsTable)
    .set({ deletedAt: new Date(), status: "canceled", updatedAt: new Date() })
    .where(and(...conds))
    .returning();
  return rows;
}

export interface ListNotificationsOptions {
  limit?: number;
  unreadOnly?: boolean;
  since?: Date;
  category?: NotificationCategory;
}

export async function listNotifications(userId: string, opts: ListNotificationsOptions = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 200);
  const conds = [
    eq(notificationsTable.userId, userId),
    isNull(notificationsTable.deletedAt),
  ];
  if (opts.unreadOnly) conds.push(isNull(notificationsTable.readAt));
  if (opts.category) conds.push(eq(notificationsTable.category, opts.category));
  if (opts.since) conds.push(sql`${notificationsTable.updatedAt} > ${opts.since}`);
  return db
    .select()
    .from(notificationsTable)
    .where(and(...conds))
    .orderBy(desc(notificationsTable.updatedAt))
    .limit(limit);
}

export async function unreadCount(userId: string): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(notificationsTable)
    .where(
      and(
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.deletedAt),
        isNull(notificationsTable.readAt),
      ),
    );
  return Number(row?.value ?? 0);
}

export async function markRead(userId: string, id: string) {
  const [row] = await db
    .update(notificationsTable)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(notificationsTable.userId, userId),
        eq(notificationsTable.id, id),
        isNull(notificationsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

export async function markAllRead(userId: string) {
  const rows = await db
    .update(notificationsTable)
    .set({ readAt: new Date(), updatedAt: new Date() })
    .where(
      and(
        eq(notificationsTable.userId, userId),
        isNull(notificationsTable.deletedAt),
        isNull(notificationsTable.readAt),
      ),
    )
    .returning({ id: notificationsTable.id });
  return rows.length;
}

export async function dismiss(userId: string, id: string) {
  const [row] = await db
    .update(notificationsTable)
    .set({ deletedAt: new Date(), status: "dismissed", updatedAt: new Date() })
    .where(
      and(
        eq(notificationsTable.userId, userId),
        eq(notificationsTable.id, id),
        isNull(notificationsTable.deletedAt),
      ),
    )
    .returning();
  return row ?? null;
}

/** Returns notifications whose scheduledFor (in metadata) is due and have not been sent. */
export async function listDueNow(now: Date = new Date()) {
  // scheduled_for lives in metadata jsonb. Compare via SQL cast.
  return db
    .select()
    .from(notificationsTable)
    .where(
      and(
        isNull(notificationsTable.sentAt),
        isNull(notificationsTable.deletedAt),
        sql`(${notificationsTable.metadata} ->> 'scheduledFor')::timestamptz <= ${now}`,
      ),
    )
    .limit(500);
}

/**
 * Atomically claim due notifications: marks them sent in a single UPDATE...RETURNING.
 * Prevents duplicate delivery if multiple workers/ticks race. Drops anything older
 * than `staleAfterMs` so a worker recovering from long downtime does not burst-deliver
 * stale leave_for_event / alarm reminders.
 */
export async function claimDueNow(opts: { now?: Date; staleAfterMs?: number; limit?: number } = {}) {
  const now = opts.now ?? new Date();
  const staleAfterMs = opts.staleAfterMs ?? 2 * 60 * 60 * 1000; // 2h
  const cutoff = new Date(now.getTime() - staleAfterMs);
  const limit = opts.limit ?? 500;
  const rows = await db.execute(sql`
    UPDATE ${notificationsTable}
    SET sent_at = ${now}, updated_at = ${now}
    WHERE id IN (
      SELECT id FROM ${notificationsTable}
      WHERE sent_at IS NULL
        AND deleted_at IS NULL
        AND (metadata ->> 'scheduledFor')::timestamptz <= ${now}
        AND (metadata ->> 'scheduledFor')::timestamptz >= ${cutoff}
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    )
    RETURNING id, user_id AS "userId", category, title, deep_link AS "deepLink",
              linked_object_type AS "linkedObjectType", linked_object_id AS "linkedObjectId"
  `);
  return rows.rows as Array<{
    id: string;
    userId: string;
    category: string;
    title: string;
    deepLink: string | null;
    linkedObjectType: string | null;
    linkedObjectId: string | null;
  }>;
}

export async function markDelivered(ids: string[]) {
  if (ids.length === 0) return 0;
  const rows = await db
    .update(notificationsTable)
    .set({ sentAt: new Date(), updatedAt: new Date() })
    .where(or(...ids.map((id) => eq(notificationsTable.id, id))))
    .returning({ id: notificationsTable.id });
  return rows.length;
}
