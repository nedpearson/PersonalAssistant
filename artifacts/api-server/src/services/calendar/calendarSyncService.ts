/**
 * Push-to-Google for calendar events. The pull side lives in the existing
 * `calendarSync.ts` (kept for compatibility) and the low-level Google
 * Calendar API client lives in `googleCalendar.ts`.
 *
 * This module is failure-tolerant: if the Replit Google Calendar connector
 * is not configured or returns an error, we still keep the local row and
 * surface the failure so the UI can show "saved locally — Google sync
 * failed".
 */
import * as google from "../googleCalendar";
import {
  setEventProviderId,
  type CreateLocalEventInput,
} from "./calendarService";
import { assertConnectorOwner } from "../connectorOwnerGuard";

export interface PushEventInput {
  /** LifeFlow userId of the caller — enforced against the connector owner. */
  userId: string;
  localEventId: string;
  providerCalendarId: string | null;
  /** Existing Google event id, if any — used for idempotency. */
  existingProviderEventId?: string | null;
  timezone?: string | null;
  title: string;
  description?: string | null;
  location?: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  attendees?: Array<{ email: string; displayName?: string | null }>;
  /** If true, ask Google to send invite emails to attendees. */
  sendUpdates?: boolean;
}

export interface PushEventResult {
  pushed: boolean;
  providerEventId: string | null;
  error: string | null;
}

export async function pushEventToGoogle(input: PushEventInput): Promise<PushEventResult> {
  try {
    assertConnectorOwner(input.userId);
  } catch (err) {
    return {
      pushed: false,
      providerEventId: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  if (!input.providerCalendarId) {
    return { pushed: false, providerEventId: null, error: "Calendar is not synced with Google" };
  }
  // Idempotency: if this local row already has a provider event id, do not
  // re-create on Google. (A future enhancement could PATCH the existing event;
  // for now we skip to avoid duplicate event spam.)
  if (input.existingProviderEventId) {
    return { pushed: true, providerEventId: input.existingProviderEventId, error: null };
  }
  const start = input.startsAt.toISOString();
  const end = input.endsAt.toISOString();
  const body: Parameters<typeof google.createEvent>[1] = input.allDay
    ? {
        summary: input.title,
        description: input.description ?? undefined,
        location: input.location ?? undefined,
        start: { date: start.slice(0, 10) },
        end: { date: end.slice(0, 10) },
        attendees: input.attendees?.map((a) => ({
          email: a.email,
          displayName: a.displayName ?? undefined,
        })),
      }
    : {
        summary: input.title,
        description: input.description ?? undefined,
        location: input.location ?? undefined,
        start: { dateTime: start, timeZone: input.timezone ?? "UTC" },
        end: { dateTime: end, timeZone: input.timezone ?? "UTC" },
        attendees: input.attendees?.map((a) => ({
          email: a.email,
          displayName: a.displayName ?? undefined,
        })),
      };

  try {
    const created = await google.createEvent(input.providerCalendarId, body, {
      sendUpdates: input.sendUpdates ? "all" : "none",
    });
    if (created?.id) {
      await setEventProviderId(input.localEventId, created.id);
      return { pushed: true, providerEventId: created.id, error: null };
    }
    return { pushed: false, providerEventId: null, error: "Google did not return an event id" };
  } catch (err) {
    return {
      pushed: false,
      providerEventId: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Type alias re-export so the agent can import the createLocal input shape. */
export type LocalEventInput = CreateLocalEventInput;
