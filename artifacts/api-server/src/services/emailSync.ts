import { db, emailThreadsTable, emailMessagesTable } from "@workspace/db";
import { eq, and, desc } from "drizzle-orm";
import { listThreads, getThread, getHeader, extractBody } from "./gmail";
import { assertConnectorOwner } from "./connectorOwnerGuard";

export async function syncEmails(
  userId: string,
  opts: { maxThreads?: number; query?: string } = {},
): Promise<{ threadsUpserted: number; messagesUpserted: number }> {
  assertConnectorOwner(userId);
  const maxThreads = opts.maxThreads ?? 50;
  const query = opts.query ?? "in:inbox";

  const { threads } = await listThreads({ maxResults: maxThreads, q: query });

  let threadsUpserted = 0;
  let messagesUpserted = 0;

  for (const t of threads) {
    const full = await getThread(t.id);
    const messages = full.messages ?? [];
    if (messages.length === 0) continue;

    const lastMsg = messages[messages.length - 1];
    const subject = getHeader(lastMsg, "subject") || "(no subject)";
    const lastMessageAt = lastMsg.internalDate
      ? new Date(Number(lastMsg.internalDate))
      : new Date();
    const labelIds = messages.flatMap((m) => m.labelIds ?? []);
    const category = labelIds.includes("INBOX")
      ? "inbox"
      : labelIds.includes("SENT")
        ? "sent"
        : labelIds.includes("SPAM")
          ? "spam"
          : "other";

    const [thread] = await db
      .insert(emailThreadsTable)
      .values({
        userId,
        providerThreadId: t.id,
        subject,
        snippet: full.snippet ?? lastMsg.snippet ?? null,
        lastMessageAt,
        category,
        source: "google",
      })
      .onConflictDoUpdate({
        target: [emailThreadsTable.userId, emailThreadsTable.providerThreadId],
        set: {
          subject,
          snippet: full.snippet ?? lastMsg.snippet ?? null,
          lastMessageAt,
          category,
          updatedAt: new Date(),
        },
      })
      .returning();

    threadsUpserted++;

    for (const msg of messages) {
      const from = getHeader(msg, "from");
      const to = getHeader(msg, "to");
      const msgSubject = getHeader(msg, "subject") || subject;
      const date = msg.internalDate ? new Date(Number(msg.internalDate)) : new Date();
      const bodyText = extractBody(msg.payload);
      const labels = (msg.labelIds ?? []).join(",");
      const isRead = !(msg.labelIds ?? []).includes("UNREAD");

      await db
        .insert(emailMessagesTable)
        .values({
          userId,
          threadId: thread.id,
          providerMessageId: msg.id,
          providerThreadId: t.id,
          from,
          to,
          subject: msgSubject,
          snippet: msg.snippet ?? null,
          bodyText: bodyText.slice(0, 50000),
          labels,
          isRead,
          receivedAt: date,
          source: "google",
        })
        .onConflictDoUpdate({
          target: [emailMessagesTable.userId, emailMessagesTable.providerMessageId],
          set: {
            snippet: msg.snippet ?? null,
            bodyText: bodyText.slice(0, 50000),
            labels,
            isRead,
            updatedAt: new Date(),
          },
        });

      messagesUpserted++;
    }
  }

  return { threadsUpserted, messagesUpserted };
}

export async function getThreadsForUser(
  userId: string,
  opts: { category?: string; limit?: number; offset?: number } = {},
) {
  const conditions = [eq(emailThreadsTable.userId, userId)];
  if (opts.category) conditions.push(eq(emailThreadsTable.category, opts.category));

  return db
    .select()
    .from(emailThreadsTable)
    .where(and(...conditions))
    .orderBy(desc(emailThreadsTable.lastMessageAt))
    .limit(opts.limit ?? 50)
    .offset(opts.offset ?? 0);
}

export async function getMessagesForThread(userId: string, threadId: string) {
  return db
    .select()
    .from(emailMessagesTable)
    .where(and(eq(emailMessagesTable.userId, userId), eq(emailMessagesTable.threadId, threadId)))
    .orderBy(emailMessagesTable.receivedAt);
}

export async function markThreadRead(userId: string, threadId: string) {
  await db
    .update(emailMessagesTable)
    .set({ isRead: true, updatedAt: new Date() })
    .where(and(eq(emailMessagesTable.userId, userId), eq(emailMessagesTable.threadId, threadId)));
}
