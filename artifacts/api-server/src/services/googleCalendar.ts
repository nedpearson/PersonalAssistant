import { ReplitConnectors } from "@replit/connectors-sdk";

// Never cache — tokens expire
function getClient() {
  return new ReplitConnectors();
}

export interface GCalEvent {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start: { dateTime?: string; date?: string; timeZone?: string };
  end: { dateTime?: string; date?: string; timeZone?: string };
  recurrence?: string[];
  attendees?: Array<{ email: string; displayName?: string; responseStatus?: string; organizer?: boolean }>;
  status?: string;
}

export interface GCalCalendar {
  id: string;
  summary: string;
  description?: string;
  backgroundColor?: string;
  timeZone?: string;
  primary?: boolean;
  accessRole?: string;
}

const V3 = "/calendar/v3";

export async function listCalendars(): Promise<GCalCalendar[]> {
  const connectors = getClient();
  const res = await connectors.proxy("google-calendar", `${V3}/users/me/calendarList`, { method: "GET" });
  const body = await res.json() as { items?: GCalCalendar[] };
  return body.items ?? [];
}

export async function listEvents(
  calendarId: string,
  opts: { timeMin?: string; timeMax?: string; maxResults?: number } = {},
): Promise<GCalEvent[]> {
  const params = new URLSearchParams();
  params.set("singleEvents", "true");
  params.set("orderBy", "startTime");
  params.set("maxResults", String(opts.maxResults ?? 250));
  if (opts.timeMin) params.set("timeMin", opts.timeMin);
  if (opts.timeMax) params.set("timeMax", opts.timeMax);

  const connectors = getClient();
  const res = await connectors.proxy(
    "google-calendar",
    `${V3}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
    { method: "GET" },
  );
  const body = await res.json() as { items?: GCalEvent[] };
  return body.items ?? [];
}

export async function createEvent(
  calendarId: string,
  event: Partial<GCalEvent>,
  opts: { sendUpdates?: "all" | "externalOnly" | "none" } = {},
): Promise<GCalEvent> {
  const connectors = getClient();
  const params = new URLSearchParams();
  if (opts.sendUpdates) params.set("sendUpdates", opts.sendUpdates);
  const qs = params.toString();
  const res = await connectors.proxy(
    "google-calendar",
    `${V3}/calendars/${encodeURIComponent(calendarId)}/events${qs ? `?${qs}` : ""}`,
    {
      method: "POST",
      body: JSON.stringify(event),
      headers: { "Content-Type": "application/json" },
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google Calendar createEvent failed: ${res.status} ${body.slice(0, 300)}`);
  }
  return await res.json() as GCalEvent;
}

export async function updateEvent(
  calendarId: string,
  eventId: string,
  patch: Partial<GCalEvent>,
): Promise<GCalEvent> {
  const connectors = getClient();
  const res = await connectors.proxy(
    "google-calendar",
    `${V3}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(patch),
      headers: { "Content-Type": "application/json" },
    },
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Google Calendar updateEvent failed: ${res.status} ${body.slice(0, 300)}`);
  }
  return await res.json() as GCalEvent;
}

export async function deleteEvent(calendarId: string, eventId: string): Promise<void> {
  const connectors = getClient();
  await connectors.proxy(
    "google-calendar",
    `${V3}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    { method: "DELETE" },
  );
}
