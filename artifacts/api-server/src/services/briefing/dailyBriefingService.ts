/**
 * Phase 16 — Voice Daily Briefing
 *
 * Aggregates the user's "today" view across calendar, kids, tasks,
 * reminders, alarms, timers, groceries, meal plan, DoorDash drafts,
 * important emails, and the next navigation destination.
 *
 * Each section returns small, drill-down-friendly items (id + name +
 * deep-link path). The voice layer renders a short spoken summary; the
 * UI consumes the structured payload for clickable rows.
 *
 * Scopes:
 *   - "full"             → everything (used by /briefing/daily and "what's my day look like")
 *   - "kids"             → only events tagged with a familyMember
 *   - "orders"           → groceries + doordash drafts (what to order)
 *   - "doordash_drafts"  → just the open DoorDash drafts
 *   - "reminders_alarms" → reminders + alarms + timers
 *   - "leave_soon"       → the next event whose `leaveBy` is within LEAVE_SOON_WINDOW_MIN
 */
import { and, desc, eq, gte, isNull, lte, ne } from "drizzle-orm";
import { db } from "@workspace/db";
import {
  calendarEventsTable,
  familyMembersTable,
  doordashOrderDraftsTable,
  emailMessagesTable,
  usersTable,
} from "@workspace/db";

import { listTasks } from "../taskService";
import { listReminders } from "../reminderService";
import { listAlarms } from "../alarmService";
import { listTimers } from "../timerService";
import { getOrCreateDefaultList, listGroceryItems } from "../groceryService";
import { listRecipes } from "../meals/recipeService";
import { isValidLocation } from "../calendar/eventLocationService";
import { buildWazeDeepLink } from "../navigation/wazeDeepLinkService";
import { buildGoogleMapsDeepLink } from "../navigation/googleMapsLinkService";

export const DEFAULT_LEAVE_BUFFER_MINUTES = 20;
export const LEAVE_SOON_WINDOW_MIN = 30;
const IMPORTANT_EMAIL_LOOKBACK_HOURS = 24;
const MAX_ITEMS_PER_SECTION = 10;

export type BriefingScope =
  | "full"
  | "kids"
  | "orders"
  | "doordash_drafts"
  | "reminders_alarms"
  | "leave_soon";

export interface BriefingItem {
  id: string;
  title: string;
  subtitle?: string | null;
  at?: string | null; // ISO
  deepLink: string;
}

export interface BriefingEvent extends BriefingItem {
  startsAt: string;
  endsAt?: string | null;
  location?: string | null;
  familyMember?: { id: string; name: string } | null;
  hasLocation: boolean;
  leaveBy?: string | null;
  nav?: { waze: string | null; googleMaps: string | null } | null;
}

export interface BriefingDraft extends BriefingItem {
  storeName?: string | null;
  vertical: string;
  itemCount: number;
  status: string;
}

export interface DailyBriefing {
  scope: BriefingScope;
  generatedAt: string;
  todayWindow: { start: string; end: string };
  spokenReply: string;
  /** Best-effort short summary line per section the voice layer can use. */
  summary: {
    events: number;
    kidEvents: number;
    tasksDue: number;
    reminders: number;
    alarms: number;
    timers: number;
    groceries: number;
    mealPlan: number;
    doordashDrafts: number;
    importantEmails: number;
    needsToLeaveSoon: boolean;
  };
  events: BriefingEvent[];
  kidEvents: BriefingEvent[];
  tasks: BriefingItem[];
  reminders: BriefingItem[];
  alarms: BriefingItem[];
  timers: BriefingItem[];
  groceries: BriefingItem[];
  mealPlan: BriefingItem[];
  doordashDrafts: BriefingDraft[];
  importantEmails: BriefingItem[];
  nextNavigation: BriefingEvent | null;
  leaveSoon: BriefingEvent | null;
}

function startOfTodayUTC(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
function endOfTodayUTC(now: Date = new Date()): Date {
  const d = new Date(now);
  d.setUTCHours(23, 59, 59, 999);
  return d;
}

/**
 * Returns the offset (in ms) such that `utcInstant - offset` represents
 * the same wall-clock moment in `tz`. For "UTC" this is always 0.
 */
function getTzOffsetMs(date: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const p of dtf.formatToParts(date)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  // Intl renders 24-hour "24" for midnight in some locales; normalize.
  const hour = parts.hour === "24" ? "00" : parts.hour;
  const asUTC = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUTC - date.getTime();
}

function startOfTodayInTz(now: Date, tz: string): Date {
  if (tz === "UTC") return startOfTodayUTC(now);
  // Get year/month/day as observed in tz.
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts: Record<string, string> = {};
  for (const p of dtf.formatToParts(now)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  const utcMidnight = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    0,
    0,
    0,
    0,
  );
  // utcMidnight is the wall-clock midnight interpreted as UTC; subtract
  // the tz offset at that instant to get the actual UTC instant.
  const offset = getTzOffsetMs(new Date(utcMidnight), tz);
  return new Date(utcMidnight - offset);
}

function endOfTodayInTz(now: Date, tz: string): Date {
  if (tz === "UTC") return endOfTodayUTC(now);
  const start = startOfTodayInTz(now, tz);
  // 24h - 1ms after the local-midnight UTC instant.
  return new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);
}

async function loadUserTimezone(userId: string): Promise<string> {
  const [row] = await db
    .select({ timezone: usersTable.timezone })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return row?.timezone || "UTC";
}

function lifeflow(path: string): string {
  return `lifeflow://${path.replace(/^\//, "")}`;
}

function eventDeepLink(eventId: string): string {
  return lifeflow(`calendar/${eventId}`);
}

function computeLeaveBy(startsAt: Date, hasLocation: boolean): Date | null {
  if (!hasLocation) return null;
  return new Date(startsAt.getTime() - DEFAULT_LEAVE_BUFFER_MINUTES * 60_000);
}

function asBriefingEvent(e: {
  id: string;
  title: string;
  startsAt: Date;
  endsAt?: Date | null;
  location?: string | null;
  familyMemberId?: string | null;
  familyMemberName?: string | null;
}): BriefingEvent {
  const hasLocation = isValidLocation(e.location ?? null);
  const leaveBy = computeLeaveBy(e.startsAt, hasLocation);
  const familyMember =
    e.familyMemberId && e.familyMemberName
      ? { id: e.familyMemberId, name: e.familyMemberName }
      : null;
  const nav = hasLocation && e.location
    ? {
        waze: buildWazeDeepLink({ address: e.location, utmSource: "lifeflow_briefing" }),
        googleMaps: buildGoogleMapsDeepLink({ address: e.location }),
      }
    : null;
  return {
    id: e.id,
    title: e.title,
    subtitle: familyMember ? `For ${familyMember.name}` : e.location ?? null,
    at: e.startsAt.toISOString(),
    startsAt: e.startsAt.toISOString(),
    endsAt: e.endsAt ? e.endsAt.toISOString() : null,
    location: e.location ?? null,
    familyMember,
    hasLocation,
    leaveBy: leaveBy ? leaveBy.toISOString() : null,
    nav,
    deepLink: eventDeepLink(e.id),
  };
}

async function loadTodaysEvents(userId: string, start: Date, end: Date) {
  // Pull events overlapping the day, then split mine vs kids.
  const rows = await db
    .select({
      id: calendarEventsTable.id,
      title: calendarEventsTable.title,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      location: calendarEventsTable.location,
      familyMemberId: calendarEventsTable.familyMemberId,
    })
    .from(calendarEventsTable)
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
        gte(calendarEventsTable.startsAt, start),
        lte(calendarEventsTable.startsAt, end),
      ),
    )
    .orderBy(calendarEventsTable.startsAt);

  // Resolve family-member names in one batch.
  const fmIds = Array.from(
    new Set(rows.map((r) => r.familyMemberId).filter((x): x is string => !!x)),
  );
  const fmMap = new Map<string, string>();
  if (fmIds.length > 0) {
    const fms = await db
      .select({ id: familyMembersTable.id, name: familyMembersTable.name })
      .from(familyMembersTable)
      .where(eq(familyMembersTable.userId, userId));
    for (const m of fms) fmMap.set(m.id, m.name);
  }

  return rows.map((r) =>
    asBriefingEvent({
      ...r,
      familyMemberName: r.familyMemberId ? fmMap.get(r.familyMemberId) ?? null : null,
    }),
  );
}

async function loadDoorDashDrafts(userId: string): Promise<BriefingDraft[]> {
  // "Open" drafts = not yet handed off (handoffAt null) and status != confirmed/canceled.
  const rows = await db
    .select()
    .from(doordashOrderDraftsTable)
    .where(
      and(
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
        isNull(doordashOrderDraftsTable.handoffAt),
        ne(doordashOrderDraftsTable.status, "canceled"),
      ),
    )
    .orderBy(desc(doordashOrderDraftsTable.createdAt))
    .limit(MAX_ITEMS_PER_SECTION);

  return rows.map((d) => ({
    id: d.id,
    title: d.storeName || `${d.vertical} order`,
    subtitle: d.deliveryAddress ?? null,
    at: d.createdAt.toISOString(),
    storeName: d.storeName ?? null,
    vertical: d.vertical,
    itemCount: 0, // populated lazily by drill-down — keep aggregator cheap
    status: d.status,
    deepLink: lifeflow(`doordash/draft/${d.id}`),
  }));
}

async function loadImportantEmails(userId: string): Promise<BriefingItem[]> {
  // Heuristic: unread messages in the last 24h. The future hook is a
  // category/sender allowlist; for now unread+recent is the bar.
  const cutoff = new Date(Date.now() - IMPORTANT_EMAIL_LOOKBACK_HOURS * 3600_000);
  const rows = await db
    .select({
      id: emailMessagesTable.id,
      threadId: emailMessagesTable.threadId,
      subject: emailMessagesTable.subject,
      from: emailMessagesTable.from,
      receivedAt: emailMessagesTable.receivedAt,
    })
    .from(emailMessagesTable)
    .where(
      and(
        eq(emailMessagesTable.userId, userId),
        isNull(emailMessagesTable.deletedAt),
        eq(emailMessagesTable.isRead, false),
        gte(emailMessagesTable.receivedAt, cutoff),
      ),
    )
    .orderBy(desc(emailMessagesTable.receivedAt))
    .limit(MAX_ITEMS_PER_SECTION);

  return rows.map((r) => ({
    id: r.id,
    title: r.subject || "(no subject)",
    subtitle: r.from ?? null,
    at: r.receivedAt ? r.receivedAt.toISOString() : null,
    deepLink: lifeflow(`email/thread/${r.threadId}`),
  }));
}

export interface BriefingOptions {
  scope?: BriefingScope;
  now?: Date;
}

export async function buildDailyBriefing(
  userId: string,
  opts: BriefingOptions = {},
): Promise<DailyBriefing> {
  const scope: BriefingScope = opts.scope ?? "full";
  const now = opts.now ?? new Date();
  const tz = await loadUserTimezone(userId);
  const start = startOfTodayInTz(now, tz);
  const end = endOfTodayInTz(now, tz);

  const wantsAll = scope === "full";
  const wantsKids = wantsAll || scope === "kids";
  const wantsOrders = wantsAll || scope === "orders";
  const wantsDrafts = wantsAll || scope === "orders" || scope === "doordash_drafts";
  const wantsReminders =
    wantsAll || scope === "reminders_alarms" || scope === "leave_soon";
  const wantsLeaveSoon = wantsAll || scope === "leave_soon";

  const [
    eventsAll,
    tasks,
    reminders,
    alarms,
    timers,
    groceriesList,
    drafts,
    recipes,
    importantEmails,
  ] = await Promise.all([
    // events: needed for full, kids, leave_soon, and "next navigation"
    wantsAll || wantsKids || wantsLeaveSoon
      ? loadTodaysEvents(userId, start, end)
      : Promise.resolve([] as BriefingEvent[]),
    wantsAll ? listTasks(userId, { view: "today" }) : Promise.resolve([]),
    wantsReminders
      ? listReminders(userId, { status: "scheduled" })
      : Promise.resolve([]),
    wantsReminders ? listAlarms(userId) : Promise.resolve([]),
    wantsReminders ? listTimers(userId) : Promise.resolve([]),
    wantsOrders ? getOrCreateDefaultList(userId) : Promise.resolve(null),
    wantsDrafts ? loadDoorDashDrafts(userId) : Promise.resolve([] as BriefingDraft[]),
    wantsAll ? listRecipes(userId, { limit: 5 }) : Promise.resolve([]),
    wantsAll ? loadImportantEmails(userId) : Promise.resolve([] as BriefingItem[]),
  ]);

  const groceries: BriefingItem[] = [];
  if (wantsOrders && groceriesList) {
    const items = await listGroceryItems(userId, {
      listId: groceriesList.id,
      purchased: false,
    });
    for (const it of items.slice(0, MAX_ITEMS_PER_SECTION)) {
      groceries.push({
        id: it.id,
        title: it.name,
        subtitle: it.quantity ? `${it.quantity}${it.unit ? " " + it.unit : ""}` : null,
        at: null,
        deepLink: lifeflow(`grocery/${it.id}`),
      });
    }
  }

  // Split events into mine vs kids (kids = familyMemberId set).
  const kidEvents = eventsAll.filter((e) => e.familyMember !== null);
  const myEvents = eventsAll.filter((e) => e.familyMember === null);

  // Next navigation = next upcoming event (mine or kids) with a location.
  const upcomingWithLoc = eventsAll
    .filter((e) => e.hasLocation && new Date(e.startsAt) >= now)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const nextNavigation = upcomingWithLoc[0] ?? null;

  // leaveSoon = first event whose leaveBy ≤ now + LEAVE_SOON_WINDOW_MIN.
  const leaveSoonCutoff = new Date(now.getTime() + LEAVE_SOON_WINDOW_MIN * 60_000);
  const leaveSoon =
    upcomingWithLoc.find((e) => e.leaveBy && new Date(e.leaveBy) <= leaveSoonCutoff) ??
    null;

  const tasksList: BriefingItem[] = tasks.slice(0, MAX_ITEMS_PER_SECTION).map((t) => ({
    id: t.id,
    title: t.title,
    subtitle: t.category ?? null,
    at: t.dueAt ? t.dueAt.toISOString() : null,
    deepLink: lifeflow(`task/${t.id}`),
  }));

  const remindersList: BriefingItem[] = reminders
    .slice(0, MAX_ITEMS_PER_SECTION)
    .map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.message ?? null,
      at: r.remindAt ? r.remindAt.toISOString() : null,
      deepLink: lifeflow(`reminder/${r.id}`),
    }));

  const alarmsList: BriefingItem[] = alarms
    .filter((a) => a.enabled !== false)
    .slice(0, MAX_ITEMS_PER_SECTION)
    .map((a) => ({
      id: a.id,
      title: a.label || "Alarm",
      subtitle: null,
      at: a.triggerAt ? a.triggerAt.toISOString() : null,
      deepLink: lifeflow(`alarm/${a.id}`),
    }));

  const timersList: BriefingItem[] = timers
    .slice(0, MAX_ITEMS_PER_SECTION)
    .map((t) => ({
      id: t.id,
      title: t.label || "Timer",
      subtitle: null,
      at: t.expiresAt ? t.expiresAt.toISOString() : null,
      deepLink: lifeflow(`timer/${t.id}`),
    }));

  const mealPlan: BriefingItem[] = recipes.slice(0, 3).map((r) => ({
    id: r.id,
    title: r.name,
    subtitle: r.category ?? null,
    at: null,
    deepLink: lifeflow(`meals/recipe/${r.id}`),
  }));

  const summary = {
    events: myEvents.length,
    kidEvents: kidEvents.length,
    tasksDue: tasksList.length,
    reminders: remindersList.length,
    alarms: alarmsList.length,
    timers: timersList.length,
    groceries: groceries.length,
    mealPlan: mealPlan.length,
    doordashDrafts: drafts.length,
    importantEmails: importantEmails.length,
    needsToLeaveSoon: leaveSoon !== null,
  };

  const spokenReply = composeSpokenReply(scope, summary, {
    nextNavigation,
    leaveSoon,
    firstEvent: myEvents[0] ?? kidEvents[0] ?? null,
  });

  return {
    scope,
    generatedAt: now.toISOString(),
    todayWindow: { start: start.toISOString(), end: end.toISOString() },
    spokenReply,
    summary,
    events: myEvents,
    kidEvents,
    tasks: tasksList,
    reminders: remindersList,
    alarms: alarmsList,
    timers: timersList,
    groceries,
    mealPlan,
    doordashDrafts: drafts,
    importantEmails,
    nextNavigation,
    leaveSoon,
  };
}

function composeSpokenReply(
  scope: BriefingScope,
  s: DailyBriefing["summary"],
  ctx: {
    nextNavigation: BriefingEvent | null;
    leaveSoon: BriefingEvent | null;
    firstEvent: BriefingEvent | null;
  },
): string {
  switch (scope) {
    case "kids":
      if (s.kidEvents === 0) return "Nothing on the kids' calendar today.";
      return `${s.kidEvents} event${s.kidEvents === 1 ? "" : "s"} for the kids today.`;
    case "doordash_drafts":
      if (s.doordashDrafts === 0) return "You don't have any open DoorDash drafts.";
      return `You have ${s.doordashDrafts} open DoorDash draft${s.doordashDrafts === 1 ? "" : "s"}.`;
    case "orders":
      if (s.groceries === 0 && s.doordashDrafts === 0) {
        return "Nothing pending on groceries or DoorDash.";
      }
      return `${s.groceries} grocery item${s.groceries === 1 ? "" : "s"} and ${s.doordashDrafts} DoorDash draft${s.doordashDrafts === 1 ? "" : "s"}.`;
    case "reminders_alarms": {
      const parts: string[] = [];
      if (s.reminders > 0) parts.push(`${s.reminders} reminder${s.reminders === 1 ? "" : "s"}`);
      if (s.alarms > 0) parts.push(`${s.alarms} alarm${s.alarms === 1 ? "" : "s"}`);
      if (s.timers > 0) parts.push(`${s.timers} timer${s.timers === 1 ? "" : "s"}`);
      return parts.length === 0 ? "No active reminders, alarms, or timers." : parts.join(", ") + ".";
    }
    case "leave_soon":
      if (!ctx.leaveSoon) return "Nothing in the next half hour that requires leaving early.";
      return `Yes — leave by ${formatTime(ctx.leaveSoon.leaveBy)} for ${ctx.leaveSoon.title}.`;
    case "full":
    default: {
      const bits: string[] = [];
      if (s.events + s.kidEvents > 0) {
        bits.push(`${s.events + s.kidEvents} event${s.events + s.kidEvents === 1 ? "" : "s"}`);
      }
      if (s.tasksDue > 0) bits.push(`${s.tasksDue} task${s.tasksDue === 1 ? "" : "s"}`);
      if (s.doordashDrafts > 0) bits.push(`${s.doordashDrafts} DoorDash draft${s.doordashDrafts === 1 ? "" : "s"}`);
      if (s.importantEmails > 0) bits.push(`${s.importantEmails} important email${s.importantEmails === 1 ? "" : "s"}`);
      const lead = bits.length === 0 ? "Your day is clear." : `Today: ${bits.join(", ")}.`;
      const leaveBit = ctx.leaveSoon
        ? ` You should leave by ${formatTime(ctx.leaveSoon.leaveBy)} for ${ctx.leaveSoon.title}.`
        : ctx.nextNavigation
          ? ` Your next destination is ${ctx.nextNavigation.title}.`
          : "";
      return lead + leaveBit;
    }
  }
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "soon";
  const d = new Date(iso);
  const hh = d.getHours();
  const mm = d.getMinutes();
  const ampm = hh >= 12 ? "PM" : "AM";
  const h12 = ((hh + 11) % 12) + 1;
  return `${h12}:${mm.toString().padStart(2, "0")} ${ampm}`;
}
