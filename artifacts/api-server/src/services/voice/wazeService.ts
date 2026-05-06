/**
 * Waze deep-link helpers. We always emit https:// universal links because they
 * resolve to the Waze app when installed and to the website otherwise — and
 * they're trivially allowlistable.
 *
 * The Waze app honors `https://waze.com/ul?q=<address>&navigate=yes` and
 * `https://waze.com/ul?ll=<lat,lng>&navigate=yes`.
 */
import { db } from "@workspace/db";
import { calendarEventsTable } from "@workspace/db/schema";
import { and, eq, gte, isNull, isNotNull, ne, asc } from "drizzle-orm";

const WAZE_HOST_ALLOWLIST = new Set(["waze.com", "www.waze.com"]);

export function buildWazeLink(opts: { address?: string | null; lat?: number; lng?: number }): string | null {
  const params = new URLSearchParams();
  if (typeof opts.lat === "number" && typeof opts.lng === "number") {
    params.set("ll", `${opts.lat},${opts.lng}`);
  } else if (opts.address && opts.address.trim()) {
    params.set("q", opts.address.trim());
  } else {
    return null;
  }
  params.set("navigate", "yes");
  const url = `https://waze.com/ul?${params.toString()}`;
  // Defensive sanitization: parse it back to ensure it's a real allowlisted URL.
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!WAZE_HOST_ALLOWLIST.has(parsed.hostname.toLowerCase())) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface NextEventResult {
  eventId: string;
  title: string;
  startsAt: Date;
  location: string;
  wazeUrl: string;
}

/** Find the next upcoming calendar event with a non-empty location. */
export async function findNextEventWithLocation(
  userId: string,
  filterTitleContains?: string,
): Promise<NextEventResult | null> {
  const rows = await db
    .select()
    .from(calendarEventsTable)
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        gte(calendarEventsTable.startsAt, new Date()),
        isNotNull(calendarEventsTable.location),
        ne(calendarEventsTable.location, ""),
        isNull(calendarEventsTable.deletedAt),
      ),
    )
    .orderBy(asc(calendarEventsTable.startsAt))
    .limit(20);

  const match = filterTitleContains
    ? rows.find((r) => r.title.toLowerCase().includes(filterTitleContains.toLowerCase()))
    : rows[0];

  if (!match || !match.location) return null;
  const wazeUrl = buildWazeLink({ address: match.location });
  if (!wazeUrl) return null;

  return {
    eventId: match.id,
    title: match.title,
    startsAt: match.startsAt,
    location: match.location,
    wazeUrl,
  };
}
