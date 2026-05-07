/**
 * Stateful pending-confirmation store for destructive voice actions.
 *
 * Security model:
 *   - A destructive intent NEVER executes on its first utterance.
 *   - On first detection the intent + resolved object info is stored here
 *     with a 5-minute TTL.
 *   - Only a SEPARATE follow-up request whose raw text matches the
 *     confirmation regex may claim and execute the stored action.
 *   - `claimPendingConfirmation` is an atomic DELETE … RETURNING so two
 *     concurrent confirmations can never both succeed.
 */
import { db, voicePendingConfirmationsTable } from "@workspace/db";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { VoicePendingConfirmation } from "@workspace/db";

const TTL_MS = 5 * 60 * 1000;

export const CONFIRM_REGEX = /\b(yes|confirm|do it|go ahead|delete it|cancel it|forget it)\b/i;

export async function createPendingConfirmation(
  userId: string,
  intent: string,
  payload: Record<string, unknown>,
  objectId?: string | null,
  objectType?: string | null,
): Promise<void> {
  const expiresAt = new Date(Date.now() + TTL_MS);

  await db
    .insert(voicePendingConfirmationsTable)
    .values({
      userId,
      intent,
      objectId: objectId ?? null,
      objectType: objectType ?? null,
      payload,
      expiresAt,
    })
    .onConflictDoUpdate({
      target: voicePendingConfirmationsTable.userId,
      set: {
        intent,
        objectId: objectId ?? null,
        objectType: objectType ?? null,
        payload,
        expiresAt,
        createdAt: sql`now()`,
      },
    });
}

export async function claimPendingConfirmation(
  userId: string,
): Promise<VoicePendingConfirmation | null> {
  const now = new Date();

  const [row] = await db
    .delete(voicePendingConfirmationsTable)
    .where(
      and(
        eq(voicePendingConfirmationsTable.userId, userId),
        gt(voicePendingConfirmationsTable.expiresAt, now),
      ),
    )
    .returning();

  return row ?? null;
}

export async function cleanupExpiredPendingConfirmations(): Promise<void> {
  await db
    .delete(voicePendingConfirmationsTable)
    .where(lt(voicePendingConfirmationsTable.expiresAt, new Date()));
}
