/**
 * Phase 20A — Executive Orchestrator
 *
 * Situation-driven coordinator. Composes the Timeline + Predictive Assistant
 * + active doordash drafts + navigation hints into a coherent plan with
 * suggestedActions[]. Records every invocation to `orchestration_situations`
 * for audit.
 *
 * Hard rules:
 *   - Deterministic. The voice classifier already did the LLM work; we just
 *     route a `trigger` to a compose function and assemble structured output.
 *   - NEVER auto-executes destructive or paid actions. We propose; the user
 *     (or a destructive intent gate) confirms.
 *   - Every compose function returns the same `SituationResult` shape so the
 *     UI/voice surface stays simple.
 */
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import {
  db,
  doordashOrderDraftsTable,
  orchestrationSituationsTable,
  type OrchestrationTrigger,
} from "@workspace/db";
import {
  buildTimeline,
  findConflicts,
  findGaps,
  findNext,
  findOverloads,
  type TimelineItem,
} from "../timeline/lifeTimelineService";
import {
  listActivePredictions,
  runPredictionsSilent,
  type SuggestedAction,
} from "../predictive/predictiveAssistantService";
import { findEventByTitle } from "../calendar/calendarService";
import { logger } from "../../lib/logger";

export interface SituationResult {
  trigger: OrchestrationTrigger;
  situationId: string;
  contextSummary: string;
  spokenReply: string;
  deepLink: string | null;
  suggestedActions: SuggestedAction[];
  payload: Record<string, unknown>;
}

export interface RunOrchestrationInput {
  trigger: OrchestrationTrigger;
  text?: string | null;
  /** For `running_late`: substring of an event title to disambiguate. */
  eventQuery?: string | null;
  now?: Date;
}

const ORCH_MAX_TIMELINE_HORIZON_HOURS = 12;
const POST_ARRIVAL_LOOKBACK_MIN = 15;

function todayWindowUTC(now: Date): { from: Date; to: Date } {
  const from = new Date(now);
  from.setUTCHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setUTCHours(23, 59, 59, 999);
  return { from, to };
}

function nextHorizon(now: Date): { from: Date; to: Date } {
  const to = new Date(now.getTime() + ORCH_MAX_TIMELINE_HORIZON_HOURS * 3600_000);
  return { from: now, to };
}

function navActionsForEvent(item: TimelineItem | null): SuggestedAction[] {
  if (!item || !item.nav) return [];
  const out: SuggestedAction[] = [];
  if (item.nav.waze) {
    out.push({
      label: "Open in Waze",
      kind: "navigate",
      deepLink: item.nav.waze,
      intent: "navigate_to",
      payload: { provider: "waze", address: item.location, eventId: item.objectId },
    });
  }
  if (item.nav.googleMaps) {
    out.push({
      label: "Open in Google Maps",
      kind: "navigate",
      deepLink: item.nav.googleMaps,
      intent: "navigate_to",
      payload: { provider: "google_maps", address: item.location, eventId: item.objectId },
    });
  }
  return out;
}

async function loadActiveDraftsCount(userId: string): Promise<number> {
  const rows = await db
    .select({ id: doordashOrderDraftsTable.id })
    .from(doordashOrderDraftsTable)
    .where(
      and(
        eq(doordashOrderDraftsTable.userId, userId),
        isNull(doordashOrderDraftsTable.deletedAt),
        isNull(doordashOrderDraftsTable.handoffAt),
        ne(doordashOrderDraftsTable.status, "canceled"),
      ),
    );
  return rows.length;
}

// ─── Compose functions ────────────────────────────────────────────────────────

async function composeRunningLate(
  userId: string,
  input: RunOrchestrationInput,
  now: Date,
): Promise<Omit<SituationResult, "situationId">> {
  const { from, to } = nextHorizon(now);
  const timeline = await buildTimeline(userId, { from, to, kinds: ["event"] });

  let target: TimelineItem | null = null;
  if (input.eventQuery) {
    const matches = await findEventByTitle(userId, input.eventQuery, now);
    if (matches.length > 0) {
      // Prefer the timeline item whose objectId matches (so we get nav hints).
      target =
        timeline.items.find((i) => i.objectId === matches[0]!.id) ??
        timeline.items.find((i) => i.title.toLowerCase().includes(input.eventQuery!.toLowerCase())) ??
        null;
    }
  }
  if (!target) target = findNext(timeline.items, { after: now, kinds: ["event"] });

  if (!target) {
    return {
      trigger: "running_late",
      contextSummary: "No upcoming event to run late for.",
      spokenReply: "I don't see an upcoming event. You're clear.",
      deepLink: null,
      suggestedActions: [],
      payload: { found: false },
    };
  }

  const startMs = new Date(target.at).getTime();
  const leaveByMs = target.leaveBy ? new Date(target.leaveBy).getTime() : null;
  const minutesUntilStart = Math.round((startMs - now.getTime()) / 60_000);
  const lateBy = leaveByMs && leaveByMs < now.getTime()
    ? Math.round((now.getTime() - leaveByMs) / 60_000)
    : 0;

  const summary =
    lateBy > 0
      ? `Running ~${lateBy} min late for ${target.title} (starts in ${minutesUntilStart} min).`
      : `${target.title} starts in ${minutesUntilStart} min${target.location ? ` at ${target.location}` : ""}.`;

  const spoken =
    lateBy > 0
      ? `You're about ${lateBy} minutes behind for ${target.title}. Opening directions now.`
      : `${target.title} starts in ${minutesUntilStart} minutes. Here's the route.`;

  const actions: SuggestedAction[] = navActionsForEvent(target);
  // Propose downstream reschedule of N+1 if exists and within horizon.
  const after = new Date(target.endsAt ?? target.at);
  const next = findNext(timeline.items, { after, kinds: ["event"] });
  if (next) {
    actions.push({
      label: `Heads-up next: ${next.title}`,
      kind: "open",
      deepLink: next.deepLink,
      payload: { eventId: next.objectId, at: next.at },
    });
  }
  // Propose family/attendee notify (intent doesn't auto-execute).
  actions.push({
    label: "Notify attendees you're running late",
    kind: "notify",
    intent: "notify_attendees_running_late",
    payload: { eventId: target.objectId, lateBy, startsAt: target.at },
  });

  return {
    trigger: "running_late",
    contextSummary: summary,
    spokenReply: spoken,
    deepLink: target.nav?.waze ?? target.nav?.googleMaps ?? target.deepLink,
    suggestedActions: actions,
    payload: {
      eventId: target.objectId,
      title: target.title,
      startsAt: target.at,
      leaveBy: target.leaveBy,
      lateBy,
      minutesUntilStart,
      location: target.location,
    },
  };
}

async function composeMorningKickoff(
  userId: string,
  now: Date,
): Promise<Omit<SituationResult, "situationId">> {
  const { from, to } = todayWindowUTC(now);
  const [timeline, predictions, draftCount] = await Promise.all([
    buildTimeline(userId, { from, to }),
    listActivePredictions(userId, { limit: 5 }),
    loadActiveDraftsCount(userId),
  ]);
  const eventCount = timeline.counts.event;
  const taskCount = timeline.counts.task;
  const conflictCount = findConflicts(timeline.items).length;
  const next = findNext(timeline.items, { after: now });
  const summary = `${eventCount} event${eventCount === 1 ? "" : "s"}, ${taskCount} task${taskCount === 1 ? "" : "s"} due, ${conflictCount} conflict${conflictCount === 1 ? "" : "s"}, ${draftCount} draft${draftCount === 1 ? "" : "s"} pending.`;
  const spoken =
    next
      ? `Today: ${eventCount} events, ${taskCount} tasks. Next up — ${next.title}.`
      : `Today: ${eventCount} events, ${taskCount} tasks. Nothing else on the calendar.`;
  const actions: SuggestedAction[] = [];
  if (next) {
    actions.push({
      label: `Open: ${next.title}`,
      kind: "open",
      deepLink: next.deepLink,
    });
    actions.push(...navActionsForEvent(next));
  }
  for (const p of predictions.slice(0, 3)) {
    actions.push({
      label: p.title,
      kind: "prediction",
      deepLink: `lifeflow://predictions/${p.id}`,
      payload: { predictionId: p.id, kind: p.kind },
    });
  }
  return {
    trigger: "morning_kickoff",
    contextSummary: summary,
    spokenReply: spoken,
    deepLink: next?.deepLink ?? "lifeflow://timeline",
    suggestedActions: actions,
    payload: {
      counts: timeline.counts,
      conflictCount,
      draftCount,
      predictionCount: predictions.length,
      nextItemId: next?.id ?? null,
    },
  };
}

async function composePostEventArrival(
  userId: string,
  now: Date,
): Promise<Omit<SituationResult, "situationId">> {
  const { from, to } = nextHorizon(now);
  const lookback = new Date(now.getTime() - POST_ARRIVAL_LOOKBACK_MIN * 60_000);
  const timeline = await buildTimeline(userId, { from: lookback, to });
  const recentlyEnded = timeline.items
    .filter(
      (i) =>
        i.kind === "event" &&
        i.endsAt &&
        new Date(i.endsAt).getTime() <= now.getTime() &&
        new Date(i.endsAt).getTime() >= lookback.getTime(),
    )
    .pop();
  const next = findNext(timeline.items, { after: now, kinds: ["event"] });
  const summary = recentlyEnded
    ? `Wrapping up "${recentlyEnded.title}". ${next ? `Next: ${next.title}.` : "Nothing else booked."}`
    : `No event just ended.`;
  const spoken = recentlyEnded
    ? next
      ? `Looks like ${recentlyEnded.title} just wrapped. Next up — ${next.title}.`
      : `Looks like ${recentlyEnded.title} just wrapped. You're clear after this.`
    : "I don't see an event that just ended.";
  const actions: SuggestedAction[] = [];
  if (next) actions.push(...navActionsForEvent(next));
  return {
    trigger: "post_event_arrival",
    contextSummary: summary,
    spokenReply: spoken,
    deepLink: next?.deepLink ?? "lifeflow://timeline",
    suggestedActions: actions,
    payload: {
      recentlyEndedId: recentlyEnded?.objectId ?? null,
      nextEventId: next?.objectId ?? null,
    },
  };
}

async function composeWhatsMySituation(
  userId: string,
  now: Date,
): Promise<Omit<SituationResult, "situationId">> {
  const { from, to } = nextHorizon(now);
  const [timeline, predictions, draftCount] = await Promise.all([
    buildTimeline(userId, { from, to }),
    listActivePredictions(userId, { limit: 3 }),
    loadActiveDraftsCount(userId),
  ]);
  const next = findNext(timeline.items, { after: now });
  const summary =
    `Next ${ORCH_MAX_TIMELINE_HORIZON_HOURS}h: ${timeline.items.length} item${timeline.items.length === 1 ? "" : "s"}, ` +
    `${predictions.length} prediction${predictions.length === 1 ? "" : "s"}, ` +
    `${draftCount} doordash draft${draftCount === 1 ? "" : "s"}.`;
  const spoken = next
    ? `Right now: ${timeline.items.length} things ahead. Next is ${next.title}${next.at ? ` at ${new Date(next.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : ""}.`
    : `Nothing scheduled in the next ${ORCH_MAX_TIMELINE_HORIZON_HOURS} hours.`;
  const actions: SuggestedAction[] = [];
  if (next) {
    actions.push({
      label: `Open: ${next.title}`,
      kind: "open",
      deepLink: next.deepLink,
    });
    actions.push(...navActionsForEvent(next));
  }
  for (const p of predictions) {
    actions.push({
      label: p.title,
      kind: "prediction",
      deepLink: `lifeflow://predictions/${p.id}`,
      payload: { predictionId: p.id, kind: p.kind, severity: p.severity },
    });
  }
  return {
    trigger: "whats_my_situation",
    contextSummary: summary,
    spokenReply: spoken,
    deepLink: "lifeflow://timeline",
    suggestedActions: actions,
    payload: {
      counts: timeline.counts,
      predictionCount: predictions.length,
      draftCount,
    },
  };
}

async function composeOptimizeMyDay(
  userId: string,
  now: Date,
): Promise<Omit<SituationResult, "situationId">> {
  const { from, to } = todayWindowUTC(now);
  const timeline = await buildTimeline(userId, { from, to });
  const conflicts = findConflicts(timeline.items);
  const overloads = findOverloads(timeline.items, { windowHours: 2, max: 4 });
  const gaps = findGaps(timeline.items, { from: now, to, minMin: 60 });

  const summary = `${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"}, ${overloads.length} overload${overloads.length === 1 ? "" : "s"}, ${gaps.length} free window${gaps.length === 1 ? "" : "s"} >=60 min.`;
  const spoken =
    conflicts.length === 0 && overloads.length === 0
      ? gaps.length > 0
        ? `Day looks clean. You have ${gaps.length} free window${gaps.length === 1 ? "" : "s"} of an hour or more.`
        : `Day looks clean.`
      : `I see ${conflicts.length} conflict${conflicts.length === 1 ? "" : "s"} and ${overloads.length} busy window${overloads.length === 1 ? "" : "s"}. Want me to walk through them?`;

  const actions: SuggestedAction[] = [];
  for (const c of conflicts.slice(0, 3)) {
    actions.push({
      label: `Resolve conflict: ${c.a.title} vs ${c.b.title}`,
      kind: "open",
      deepLink: c.a.deepLink,
      payload: { eventA: c.a.objectId, eventB: c.b.objectId, overlapMin: c.overlapMin },
    });
  }
  for (const g of gaps.slice(0, 2)) {
    actions.push({
      label: `Free window: ${g.minutes} min`,
      kind: "info",
      payload: { start: g.start, end: g.end, minutes: g.minutes },
    });
  }
  return {
    trigger: "optimize_my_day",
    contextSummary: summary,
    spokenReply: spoken,
    deepLink: "lifeflow://timeline",
    suggestedActions: actions,
    payload: {
      conflicts: conflicts.map((c) => ({
        a: c.a.objectId,
        b: c.b.objectId,
        overlapMin: c.overlapMin,
      })),
      overloads,
      gaps: gaps.slice(0, 5),
    },
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function runOrchestration(
  userId: string,
  input: RunOrchestrationInput,
): Promise<SituationResult> {
  const now = input.now ?? new Date();

  // Refresh predictions in the background — never block the orchestrator.
  runPredictionsSilent(userId);

  let composed: Omit<SituationResult, "situationId">;
  switch (input.trigger) {
    case "running_late":
      composed = await composeRunningLate(userId, input, now);
      break;
    case "morning_kickoff":
      composed = await composeMorningKickoff(userId, now);
      break;
    case "post_event_arrival":
      composed = await composePostEventArrival(userId, now);
      break;
    case "whats_my_situation":
      composed = await composeWhatsMySituation(userId, now);
      break;
    case "optimize_my_day":
      composed = await composeOptimizeMyDay(userId, now);
      break;
    default: {
      const _exhaustive: never = input.trigger;
      throw new Error(`Unsupported orchestration trigger: ${String(_exhaustive)}`);
    }
  }

  const [audit] = await db
    .insert(orchestrationSituationsTable)
    .values({
      userId,
      trigger: input.trigger,
      text: input.text ?? null,
      contextSummary: composed.contextSummary,
      spokenReply: composed.spokenReply,
      deepLink: composed.deepLink ?? null,
      suggestedActions: composed.suggestedActions,
      payload: composed.payload,
      source: "ai",
    })
    .returning({ id: orchestrationSituationsTable.id });

  return {
    ...composed,
    situationId: audit!.id,
  };
}

export async function listRecentSituations(userId: string, limit = 20) {
  const rows = await db
    .select()
    .from(orchestrationSituationsTable)
    .where(eq(orchestrationSituationsTable.userId, userId))
    .orderBy(desc(orchestrationSituationsTable.createdAt))
    .limit(Math.min(Math.max(limit, 1), 100));
  return rows;
}

export async function getSnapshot(userId: string, now: Date = new Date()) {
  const { from, to } = nextHorizon(now);
  const [timeline, predictions, draftCount, recent] = await Promise.all([
    buildTimeline(userId, { from, to }),
    listActivePredictions(userId, { limit: 10 }),
    loadActiveDraftsCount(userId),
    listRecentSituations(userId, 5),
  ]);
  return {
    generatedAt: now.toISOString(),
    horizonHours: ORCH_MAX_TIMELINE_HORIZON_HOURS,
    timeline,
    predictions,
    activeDoordashDrafts: draftCount,
    recentSituations: recent.map((r) => ({
      id: r.id,
      trigger: r.trigger,
      contextSummary: r.contextSummary,
      spokenReply: r.spokenReply,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

logger.debug("executiveOrchestratorService loaded");
