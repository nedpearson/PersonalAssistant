/**
 * Phase 20A — Realtime Life Timeline Engine
 *
 * Read-only aggregator that produces a single chronological view across
 * calendar / tasks / reminders / alarms / timers / doordash. Predictive
 * Assistant + Executive Orchestrator both consume this; the API exposes it
 * directly at /timeline.
 *
 * Design notes:
 *   - Source of truth lives in domain services. We do not re-query their
 *     tables raw — we call their `list*` helpers so soft-delete + scoping
 *     rules stay in one place.
 *   - DoorDash drafts have no temporal anchor of their own; we surface them
 *     at `createdAt + 30min` (matches Phase 19 doordash_checkout reminder).
 *   - Single Promise.all fan-out scoped by userId. MAX_ITEMS = 200.
 *   - Conflict / overload / gap helpers are pure functions over TimelineItem[]
 *     so the orchestrator can reuse them without re-querying.
 */
import { and, eq, gte, isNull, lte, ne } from "drizzle-orm";
import {
  db,
  calendarEventsTable,
  doordashOrderDraftsTable,
  familyMembersTable,
} from "@workspace/db";
import { listTasks } from "../taskService";
import { listReminders } from "../reminderService";
import { listAlarms } from "../alarmService";
import { listTimers } from "../timerService";
import { isValidLocation } from "../calendar/eventLocationService";
import { buildWazeDeepLink } from "../navigation/wazeDeepLinkService";
import { buildGoogleMapsDeepLink } from "../navigation/googleMapsLinkService";

export const MAX_TIMELINE_ITEMS = 200;
export const DEFAULT_LEAVE_BUFFER_MINUTES = 20;
const DOORDASH_CHECKOUT_OFFSET_MIN = 30;

export const TIMELINE_KINDS = [
  "event",
  "task",
  "reminder",
  "alarm",
  "timer",
  "doordash_draft",
] as const;
export type TimelineKind = (typeof TIMELINE_KINDS)[number];

export type TimelineSeverity = "info" | "warn" | "critical";

export interface TimelineNavHints {
  waze: string | null;
  googleMaps: string | null;
}

export interface TimelineItem {
  id: string; // `${kind}:${objectId}`
  kind: TimelineKind;
  objectType: string;
  objectId: string;
  title: string;
  subtitle?: string | null;
  /** Primary chronological anchor. For events = startsAt; tasks = dueAt; etc. */
  at: string; // ISO
  /** Optional end (events). */
  endsAt?: string | null;
  location?: string | null;
  hasLocation: boolean;
  leaveBy?: string | null;
  nav?: TimelineNavHints | null;
  severity: TimelineSeverity;
  /** Stable deep link for the UI / voice surface. */
  deepLink: string;
  /** Domain-specific extras (priority, vertical, familyMember, etc.). */
  meta?: Record<string, unknown>;
}

export interface BuildTimelineOptions {
  from: Date;
  to: Date;
  kinds?: TimelineKind[];
  now?: Date;
}

export interface Timeline {
  from: string;
  to: string;
  generatedAt: string;
  items: TimelineItem[];
  counts: Record<TimelineKind, number>;
}

function lifeflow(path: string): string {
  return `lifeflow://${path.replace(/^\//, "")}`;
}

function inWindow(d: Date | null | undefined, from: Date, to: Date): boolean {
  if (!d) return false;
  return d.getTime() >= from.getTime() && d.getTime() <= to.getTime();
}

function computeLeaveBy(startsAt: Date, hasLocation: boolean): Date | null {
  if (!hasLocation) return null;
  return new Date(startsAt.getTime() - DEFAULT_LEAVE_BUFFER_MINUTES * 60_000);
}

async function loadEvents(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
  const rows = await db
    .select({
      id: calendarEventsTable.id,
      title: calendarEventsTable.title,
      startsAt: calendarEventsTable.startsAt,
      endsAt: calendarEventsTable.endsAt,
      location: calendarEventsTable.location,
      allDay: calendarEventsTable.allDay,
      familyMemberId: calendarEventsTable.familyMemberId,
    })
    .from(calendarEventsTable)
    .where(
      and(
        eq(calendarEventsTable.userId, userId),
        isNull(calendarEventsTable.deletedAt),
        gte(calendarEventsTable.startsAt, from),
        lte(calendarEventsTable.startsAt, to),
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

  return rows.map<TimelineItem>((r) => {
    const hasLocation = isValidLocation(r.location ?? null);
    const leaveBy = !r.allDay ? computeLeaveBy(r.startsAt, hasLocation) : null;
    const nav: TimelineNavHints | null =
      hasLocation && r.location
        ? {
            waze: buildWazeDeepLink({
              address: r.location,
              utmSource: "lifeflow_timeline",
            }),
            googleMaps: buildGoogleMapsDeepLink({ address: r.location }),
          }
        : null;
    const familyMemberName = r.familyMemberId
      ? fmMap.get(r.familyMemberId) ?? null
      : null;
    return {
      id: `event:${r.id}`,
      kind: "event",
      objectType: "calendar_event",
      objectId: r.id,
      title: r.title,
      subtitle: familyMemberName ? `For ${familyMemberName}` : r.location ?? null,
      at: r.startsAt.toISOString(),
      endsAt: r.endsAt ? r.endsAt.toISOString() : null,
      location: r.location ?? null,
      hasLocation,
      leaveBy: leaveBy ? leaveBy.toISOString() : null,
      nav,
      severity: "info",
      deepLink: lifeflow(`calendar/${r.id}`),
      meta: {
        allDay: !!r.allDay,
        familyMemberId: r.familyMemberId,
        familyMemberName,
      },
    };
  });
}

async function loadTasks(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
  const rows = await listTasks(userId);
  const items: TimelineItem[] = [];
  for (const t of rows) {
    if (t.isCompleted || !t.dueAt) continue;
    const due = new Date(t.dueAt);
    if (!inWindow(due, from, to)) continue;
    const overdue = due.getTime() < Date.now();
    items.push({
      id: `task:${t.id}`,
      kind: "task",
      objectType: "task",
      objectId: t.id,
      title: t.title,
      subtitle: t.category ?? null,
      at: due.toISOString(),
      hasLocation: false,
      severity: overdue ? "warn" : t.priority >= 2 ? "warn" : "info",
      deepLink: lifeflow(`tasks/${t.id}`),
      meta: { priority: t.priority, overdue },
    });
  }
  return items;
}

async function loadReminders(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
  const rows = await listReminders(userId);
  const items: TimelineItem[] = [];
  for (const r of rows) {
    if (!r.remindAt) continue;
    const at = new Date(r.remindAt);
    if (!inWindow(at, from, to)) continue;
    items.push({
      id: `reminder:${r.id}`,
      kind: "reminder",
      objectType: "reminder",
      objectId: r.id,
      title: r.title,
      at: at.toISOString(),
      hasLocation: false,
      severity: "info",
      deepLink: lifeflow(`reminders/${r.id}`),
    });
  }
  return items;
}

async function loadAlarms(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
  const rows = await listAlarms(userId);
  const items: TimelineItem[] = [];
  for (const a of rows) {
    if (!a.enabled) continue;
    if (!a.triggerAt) continue;
    const at = new Date(a.triggerAt);
    if (!inWindow(at, from, to)) continue;
    items.push({
      id: `alarm:${a.id}`,
      kind: "alarm",
      objectType: "alarm",
      objectId: a.id,
      title: a.label,
      at: at.toISOString(),
      hasLocation: false,
      severity: "info",
      deepLink: lifeflow(`alarms/${a.id}`),
      meta: { repeat: a.repeat ?? null },
    });
  }
  return items;
}

async function loadTimers(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
  const rows = await listTimers(userId);
  const items: TimelineItem[] = [];
  for (const t of rows) {
    if (t.status !== "active" && t.status !== "running") continue;
    const at = t.expiresAt ? new Date(t.expiresAt) : null;
    if (!at || !inWindow(at, from, to)) continue;
    items.push({
      id: `timer:${t.id}`,
      kind: "timer",
      objectType: "timer",
      objectId: t.id,
      title: t.label || `${Math.round(t.durationSeconds / 60)} min timer`,
      at: at.toISOString(),
      hasLocation: false,
      severity: "info",
      deepLink: lifeflow(`timers/${t.id}`),
    });
  }
  return items;
}

async function loadDoordashDrafts(
  userId: string,
  from: Date,
  to: Date,
): Promise<TimelineItem[]> {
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
    );
  const items: TimelineItem[] = [];
  for (const d of rows) {
    const checkoutAt = new Date(
      d.createdAt.getTime() + DOORDASH_CHECKOUT_OFFSET_MIN * 60_000,
    );
    if (!inWindow(checkoutAt, from, to)) continue;
    items.push({
      id: `doordash_draft:${d.id}`,
      kind: "doordash_draft",
      objectType: "doordash_order_draft",
      objectId: d.id,
      title: d.storeName || `${d.vertical} order`,
      subtitle: d.deliveryAddress ?? null,
      at: checkoutAt.toISOString(),
      hasLocation: false,
      severity: "warn",
      deepLink: lifeflow(`doordash/draft/${d.id}`),
      meta: {
        vertical: d.vertical,
        status: d.status,
        createdAt: d.createdAt.toISOString(),
      },
    });
  }
  return items;
}

export async function buildTimeline(
  userId: string,
  opts: BuildTimelineOptions,
): Promise<Timeline> {
  const from = opts.from;
  const to = opts.to;
  const wantedKinds = opts.kinds && opts.kinds.length > 0
    ? new Set(opts.kinds)
    : new Set<TimelineKind>(TIMELINE_KINDS);

  const [events, tasks, reminders, alarms, timers, drafts] = await Promise.all([
    wantedKinds.has("event") ? loadEvents(userId, from, to) : Promise.resolve([]),
    wantedKinds.has("task") ? loadTasks(userId, from, to) : Promise.resolve([]),
    wantedKinds.has("reminder")
      ? loadReminders(userId, from, to)
      : Promise.resolve([]),
    wantedKinds.has("alarm") ? loadAlarms(userId, from, to) : Promise.resolve([]),
    wantedKinds.has("timer") ? loadTimers(userId, from, to) : Promise.resolve([]),
    wantedKinds.has("doordash_draft")
      ? loadDoordashDrafts(userId, from, to)
      : Promise.resolve([]),
  ]);

  const merged: TimelineItem[] = [
    ...events,
    ...tasks,
    ...reminders,
    ...alarms,
    ...timers,
    ...drafts,
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(0, MAX_TIMELINE_ITEMS);

  const counts: Record<TimelineKind, number> = {
    event: 0,
    task: 0,
    reminder: 0,
    alarm: 0,
    timer: 0,
    doordash_draft: 0,
  };
  for (const it of merged) counts[it.kind]++;

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    generatedAt: new Date().toISOString(),
    items: merged,
    counts,
  };
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

export interface TimelineConflict {
  a: TimelineItem;
  b: TimelineItem;
  /** Minutes of overlap. */
  overlapMin: number;
}

/** Find time-overlapping pairs among events (only events have endsAt). */
export function findConflicts(items: TimelineItem[]): TimelineConflict[] {
  const events = items
    .filter((i) => i.kind === "event" && i.endsAt && !(i.meta?.allDay))
    .map((i) => ({
      item: i,
      start: new Date(i.at).getTime(),
      end: new Date(i.endsAt as string).getTime(),
    }))
    .sort((a, b) => a.start - b.start);

  const conflicts: TimelineConflict[] = [];
  for (let i = 0; i < events.length; i++) {
    const a = events[i]!;
    for (let j = i + 1; j < events.length; j++) {
      const b = events[j]!;
      if (b.start >= a.end) break;
      const overlapMs = Math.min(a.end, b.end) - b.start;
      if (overlapMs <= 0) continue;
      conflicts.push({
        a: a.item,
        b: b.item,
        overlapMin: Math.round(overlapMs / 60_000),
      });
    }
  }
  return conflicts;
}

export interface TimelineOverload {
  windowStart: string;
  windowEnd: string;
  count: number;
  itemIds: string[];
}

export function findOverloads(
  items: TimelineItem[],
  opts: { windowHours?: number; max?: number } = {},
): TimelineOverload[] {
  const windowMs = (opts.windowHours ?? 2) * 3600_000;
  const max = opts.max ?? 4;
  const sorted = items
    .map((i) => ({ item: i, t: new Date(i.at).getTime() }))
    .sort((a, b) => a.t - b.t);
  const out: TimelineOverload[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const start = sorted[i]!.t;
    const end = start + windowMs;
    const slice = sorted.filter((s) => s.t >= start && s.t <= end);
    if (slice.length > max) {
      out.push({
        windowStart: new Date(start).toISOString(),
        windowEnd: new Date(end).toISOString(),
        count: slice.length,
        itemIds: slice.map((s) => s.item.id),
      });
      // Skip ahead past this window to avoid duplicate reports.
      i += slice.length - 1;
    }
  }
  return out;
}

export interface TimelineGap {
  start: string;
  end: string;
  minutes: number;
}

export function findGaps(
  items: TimelineItem[],
  opts: { from: Date; to: Date; minMin?: number } = {
    from: new Date(),
    to: new Date(),
  },
): TimelineGap[] {
  const minMs = (opts.minMin ?? 30) * 60_000;
  const events = items
    .filter((i) => i.kind === "event" && i.endsAt)
    .map((i) => ({
      start: new Date(i.at).getTime(),
      end: new Date(i.endsAt as string).getTime(),
    }))
    .sort((a, b) => a.start - b.start);

  const gaps: TimelineGap[] = [];
  let cursor = opts.from.getTime();
  for (const e of events) {
    if (e.start - cursor >= minMs) {
      gaps.push({
        start: new Date(cursor).toISOString(),
        end: new Date(e.start).toISOString(),
        minutes: Math.round((e.start - cursor) / 60_000),
      });
    }
    cursor = Math.max(cursor, e.end);
  }
  if (opts.to.getTime() - cursor >= minMs) {
    gaps.push({
      start: new Date(cursor).toISOString(),
      end: opts.to.toISOString(),
      minutes: Math.round((opts.to.getTime() - cursor) / 60_000),
    });
  }
  return gaps;
}

export function findNext(
  items: TimelineItem[],
  opts: { after?: Date; kinds?: TimelineKind[] } = {},
): TimelineItem | null {
  const after = (opts.after ?? new Date()).getTime();
  const allowed = opts.kinds ? new Set(opts.kinds) : null;
  for (const it of items) {
    if (allowed && !allowed.has(it.kind)) continue;
    if (new Date(it.at).getTime() > after) return it;
  }
  return null;
}
