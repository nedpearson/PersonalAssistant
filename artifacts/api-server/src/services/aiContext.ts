import { db, calendarEventsTable, emailThreadsTable, emailMessagesTable } from "@workspace/db";
import { eq, and, gte, lte, desc } from "drizzle-orm";
import { format, addDays, startOfDay } from "date-fns";

/**
 * Builds a system-level context string for the AI, summarizing the user's
 * upcoming calendar events and recent emails.
 */
export async function buildUserContext(userId: string): Promise<string> {
  const now = new Date();
  const sevenDaysAhead = addDays(now, 7);
  const todayStart = startOfDay(now);

  // Upcoming calendar events (next 7 days)
  const events = await db
    .select({
      title: calendarEventsTable.title,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      description: calendarEventsTable.description,
      location: calendarEventsTable.location,
    })
    .from(calendarEventsTable)
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        gte(calendarEventsTable.startsAt, todayStart),
        lte(calendarEventsTable.startsAt, sevenDaysAhead),
      ),
    )
    .orderBy(calendarEventsTable.startsAt)
    .limit(20);

  // Recent inbox threads (last 10)
  const threads = await db
    .select({
      id: emailThreadsTable.id,
      subject: emailThreadsTable.subject,
      snippet: emailThreadsTable.snippet,
      lastMessageAt: emailThreadsTable.lastMessageAt,
      category: emailThreadsTable.category,
    })
    .from(emailThreadsTable)
    .where(and(eq(emailThreadsTable.userId, userId), eq(emailThreadsTable.category, "inbox")))
    .orderBy(desc(emailThreadsTable.lastMessageAt))
    .limit(10);

  const parts: string[] = [];

  parts.push(`Today is ${format(now, "EEEE, MMMM d, yyyy 'at' h:mm a")}.`);

  if (events.length > 0) {
    parts.push("\n## Upcoming Calendar Events (next 7 days)");
    for (const e of events) {
      const start = e.startsAt ? format(new Date(e.startsAt), "EEE MMM d 'at' h:mm a") : "TBD";
      const end = e.endsAt ? format(new Date(e.endsAt), "h:mm a") : "";
      const loc = e.location ? ` @ ${e.location}` : "";
      const desc = e.description ? ` — ${e.description.slice(0, 100)}` : "";
      parts.push(`- ${e.title} (${start}${end ? "–" + end : ""}${loc}${desc})`);
    }
  } else {
    parts.push("\n## Calendar\nNo upcoming events in the next 7 days.");
  }

  if (threads.length > 0) {
    parts.push("\n## Recent Inbox Emails");
    for (const t of threads) {
      const when = t.lastMessageAt ? format(new Date(t.lastMessageAt), "MMM d") : "";
      const snippet = t.snippet ? ` — ${t.snippet.slice(0, 120).replace(/&#39;/g, "'")}` : "";
      parts.push(`- [${when}] ${t.subject || "(no subject)"}${snippet}`);
    }
  } else {
    parts.push("\n## Inbox\nNo recent emails synced.");
  }

  return parts.join("\n");
}
