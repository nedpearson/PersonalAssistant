/**
 * Order history — append-only log of orders the user has handed off.
 * Status is informational only; we never poll DoorDash to update it.
 */
import { db } from "@workspace/db";
import { doordashOrderHistoryTable } from "@workspace/db/schema";
import { and, desc, eq, isNull } from "drizzle-orm";
import type { Source } from "@workspace/db";

export type OrderStatus = "handed_off" | "confirmed" | "canceled" | "unknown";

export async function listHistory(userId: string, limit = 50) {
  return db
    .select()
    .from(doordashOrderHistoryTable)
    .where(
      and(
        eq(doordashOrderHistoryTable.userId, userId),
        isNull(doordashOrderHistoryTable.deletedAt),
      ),
    )
    .orderBy(desc(doordashOrderHistoryTable.placedAt))
    .limit(limit);
}

export async function recordHistory(
  userId: string,
  input: {
    draftId?: string | null;
    merchantName?: string | null;
    vertical?: string | null;
    totalCents?: number | null;
    externalOrderId?: string | null;
    orderStatus?: OrderStatus;
  },
  source: Source = "siri",
) {
  const [row] = await db
    .insert(doordashOrderHistoryTable)
    .values({
      userId,
      draftId: input.draftId ?? null,
      merchantName: input.merchantName ?? null,
      vertical: input.vertical ?? null,
      totalCents: input.totalCents ?? null,
      externalOrderId: input.externalOrderId ?? null,
      orderStatus: input.orderStatus ?? "handed_off",
      source,
    })
    .returning();
  return row;
}
