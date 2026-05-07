/**
 * Bridges the classified Siri intent to a real domain service.
 * Execution rules (must hold):
 *   - Grocery / tasks / reminders / notes / calendar — auto-create when slots are sufficient.
 *   - DoorDash orders — create a DRAFT only and return a deep link. Never auto-submit checkout.
 *   - Email — never auto-send (no email send intent in router).
 *   - Deletions — require explicit confirmation (no delete intent here).
 */
import * as grocery from "../groceryService";
import { runGroceryAgent } from "./groceryAgent";
import {
  buildDoorDashGroceryDraft,
  HANDOFF_MODES,
  type HandoffMode,
  type SubstitutionPolicy,
} from "../doordash/doordashGroceryAgent";
import * as tasks from "../taskService";
import * as reminders from "../reminderService";
import * as notes from "../noteService";
import * as alarms from "../alarmService";
import * as timers from "../timerService";
import { executeDoorDashReorder } from "../doordash/doordashVoiceAgent";
import { getLatestDraft } from "../doordash/doordashCartDraftService";
import { buildDeepLink } from "../doordash/doordashHandoffService";
import {
  createRestaurantOrderDraft,
  createOrderFromTemplate,
} from "../doordash/doordashRestaurantOrderService";
import {
  createAddress as createDoorDashAddress,
} from "../doordash/doordashAddressService";
import {
  createFavorite as createDoorDashFavorite,
} from "../doordash/doordashFavoriteMerchantService";
import {
  createTemplateFromLatestDraft as createReorderTemplateFromLatestDraft,
} from "../doordash/doordashReorderTemplateService";
import type { DoorDashVertical } from "../doordash/doordashOrderParserService";
import { buildWazeLink, findNextEventWithLocation } from "./wazeService";
import {
  navigate as runNavigation,
  upsertPreference as upsertNavPreference,
  type NavProvider,
} from "../navigation/navigationService";
import { createSavedLocation } from "../navigation/savedLocationService";
import { createAlias } from "../navigation/locationAliasService";
import { buildDailyBriefing } from "../briefing/dailyBriefingService";
import { markPurchasedByName } from "../groceryService";
import { completeTaskByTitle } from "../taskService";
import {
  findEventByTitle,
  rescheduleEvent,
  cancelEvent,
  listAttendees as listEventAttendees,
} from "../calendar/calendarService";
import {
  findActiveDraftByMerchant,
  cancelDraft,
  getLatestDraft as getLatestDoorDashDraft,
} from "../doordash/doordashCartDraftService";
import { db } from "@workspace/db";
import { tasksTable, remindersTable, familyMembersTable, doordashOrderDraftsTable } from "@workspace/db";
import { eq, and, isNull, sql as drizzleSql } from "drizzle-orm";
import { runMealAgent } from "../meals/mealActionAgent";
import { findRecipeByPhrase } from "../meals/recipeService";
import { runOrchestration } from "../orchestrator/executiveOrchestratorService";
import {
  pushMissingToGroceries,
  pushMissingToDoordash,
} from "../meals/missingIngredientsService";
import { orderSimilarMeal } from "../meals/orderSimilarService";
import { findCookableRecipes } from "../pantry/cookableRecipesService";
import {
  createEventFromSlots,
  createFamilyCalendar,
  type CreateEventSlots,
} from "../calendar/calendarAgent";
import type { ClassifiedCommand, Intent } from "./siriCommandService";
import {
  upsertLearned,
  listLearned,
  deleteLearned,
} from "../personalization/learnedPreferenceService";
import {
  CONFIRM_REGEX,
  claimPendingConfirmation,
  createPendingConfirmation,
} from "./voicePendingConfirmationService";

async function findRecipeIdByPhrase(userId: string, phrase: string): Promise<string | null> {
  const r = await findRecipeByPhrase(userId, phrase);
  return r?.id ?? null;
}

const APP_SCHEME = "lifeflow";
const lifeflowLink = (path: string) => {
  const stripped = path.replace(/^\//, "");
  const [pathPart, queryPart] = stripped.split("?", 2);
  const safePath = pathPart
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  return `${APP_SCHEME}://${safePath}${queryPart ? `?${queryPart}` : ""}`;
};

export type ExecutionStatus = "executed" | "draft" | "needs_confirmation" | "unknown" | "error";

export interface ExecutionResult {
  status: ExecutionStatus;
  spokenReply: string;
  objectType?: string;
  objectId?: string;
  deepLink?: string;
  data?: Record<string, unknown>;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}
function asNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && !Number.isNaN(Number(v))) return Number(v);
  return undefined;
}
function asDate(v: unknown): Date | undefined {
  const s = asString(v);
  if (!s) return undefined;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

async function executePendingAction(
  userId: string,
  pending: Awaited<ReturnType<typeof claimPendingConfirmation>>,
): Promise<ExecutionResult | null> {
  if (!pending) return null;
  const p = pending.payload;

  switch (pending.intent) {
    case "reschedule_event": {
      const eventId = typeof p.eventId === "string" ? p.eventId : null;
      const newStartRaw = typeof p.newStart === "string" ? p.newStart : null;
      const newEndRaw = typeof p.newEnd === "string" ? p.newEnd : null;
      if (!eventId || !newStartRaw) return null;
      const newStart = new Date(newStartRaw);
      const newEnd = newEndRaw ? new Date(newEndRaw) : undefined;
      const updated = await rescheduleEvent(userId, eventId, newStart, newEnd);
      return {
        status: "executed",
        spokenReply: `Moved "${p.title ?? "the event"}" to ${newStart.toLocaleString()}.`,
        deepLink: lifeflowLink(`calendar/${eventId}`),
        objectType: "calendar_event",
        objectId: eventId,
        data: { eventId, title: p.title, newStart: updated?.startsAt, newEnd: updated?.endsAt },
      };
    }
    case "cancel_doordash_draft": {
      const draftId = typeof p.draftId === "string" ? p.draftId : null;
      if (!draftId) return null;
      const cancelled = await cancelDraft(userId, draftId);
      return {
        status: "executed",
        spokenReply: `Cancelled ${cancelled?.storeName ?? "your DoorDash draft"}.`,
        deepLink: lifeflowLink("doordash/drafts"),
        objectType: "doordash_draft",
        objectId: draftId,
        data: { draftId, storeName: cancelled?.storeName },
      };
    }
    case "delete_event": {
      const eventId = typeof p.eventId === "string" ? p.eventId : null;
      if (!eventId) return null;
      await cancelEvent(userId, eventId);
      return {
        status: "executed",
        spokenReply: `Deleted "${p.title ?? "the event"}".`,
        deepLink: lifeflowLink("calendar"),
        objectType: "calendar_event",
        objectId: eventId,
        data: { eventId, title: p.title },
      };
    }
    case "delete_task": {
      const taskId = typeof p.taskId === "string" ? p.taskId : null;
      if (!taskId) return null;
      await tasks.deleteTask(userId, taskId);
      return {
        status: "executed",
        spokenReply: `Deleted task "${p.title ?? "the task"}".`,
        deepLink: lifeflowLink("tasks"),
        objectType: "task",
        objectId: taskId,
        data: { taskId, title: p.title },
      };
    }
    case "delete_reminder": {
      const reminderId = typeof p.reminderId === "string" ? p.reminderId : null;
      if (!reminderId) return null;
      await reminders.deleteReminder(userId, reminderId);
      return {
        status: "executed",
        spokenReply: `Deleted reminder "${p.title ?? "the reminder"}".`,
        deepLink: lifeflowLink("reminders"),
        objectType: "reminder",
        objectId: reminderId,
        data: { reminderId, title: p.title },
      };
    }
    case "forget_preference": {
      const matchIds = Array.isArray(p.matchIds) ? (p.matchIds as string[]) : [];
      let removed = 0;
      for (const id of matchIds) {
        if (typeof id === "string" && (await deleteLearned(userId, id))) removed += 1;
      }
      return {
        status: "executed",
        spokenReply: `Forgot ${removed} preference${removed === 1 ? "" : "s"}.`,
        deepLink: lifeflowLink("settings/memory"),
        data: { removedCount: removed },
      };
    }
    default:
      return null;
  }
}

export async function executeIntent(
  userId: string,
  rawText: string,
  classified: ClassifiedCommand,
): Promise<ExecutionResult> {
  const slots = classified.slots ?? {};
  const intent: Intent = classified.intent;

  try {
    // Stateful confirmation gate — must come before the main switch.
    // A destructive action is only executed when:
    //   1) a prior request stored a pending confirmation record in the DB, AND
    //   2) this separate follow-up request contains confirmation words.
    // This prevents single-utterance bypass ("delete it, yes delete it").
    if (CONFIRM_REGEX.test(rawText)) {
      const pending = await claimPendingConfirmation(userId);
      if (pending) {
        const result = await executePendingAction(userId, pending);
        if (result) return result;
      }
    }

    switch (intent) {
      case "add_grocery_item": {
        // Multi-item natural-language path. The classifier may emit either
        // a "phrase" (raw text) or a pre-parsed "items" array; we prefer the
        // raw phrase + run our own LLM parser for consistency, but fall back
        // to slots.name for older Siri payloads.
        const phrase = asString(slots.phrase) ?? asString(slots.name) ?? rawText;
        const result = await runGroceryAgent(userId, phrase);
        if (result.createdCount + result.mergedCount === 0) {
          return {
            status: "needs_confirmation",
            spokenReply: result.spokenSummary,
            data: { needsConfirmation: result.needsConfirmation },
            deepLink: lifeflowLink("groceries"),
          };
        }
        const firstCreated = result.items.find((r) => r.action === "created" || r.action === "merged");
        return {
          status: "executed",
          spokenReply: classified.reply ?? result.spokenSummary,
          objectType: "grocery_item",
          objectId: firstCreated?.groceryItemId,
          deepLink: lifeflowLink(`grocery/${firstCreated?.groceryItemId ?? ""}`),
          data: { listId: result.listId, items: result.items, createdCount: result.createdCount, mergedCount: result.mergedCount },
        };
      }

      case "repeat_last_groceries": {
        const list = await grocery.getOrCreateDefaultList(userId);
        const repeated = await grocery.repeatLastWeek(userId, list.id);
        if (repeated.added === 0) {
          return {
            status: "executed",
            spokenReply: "I couldn't find any groceries from last week to repeat.",
            deepLink: lifeflowLink("groceries"),
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Added ${repeated.added} item${repeated.added === 1 ? "" : "s"} from last week to your list.`,
          objectType: "grocery_list",
          objectId: list.id,
          deepLink: lifeflowLink(`grocery/list/${list.id}`),
          data: { listId: list.id, addedCount: repeated.added },
        };
      }

      case "build_doordash_grocery_order": {
        const handoffSlot = asString(slots.handoffMode);
        const handoffMode: HandoffMode = (HANDOFF_MODES as readonly string[]).includes(handoffSlot ?? "")
          ? (handoffSlot as HandoffMode)
          : "deeplink";
        const subSlot = asString(slots.substitutionPolicy);
        const substitutionPolicy: SubstitutionPolicy =
          subSlot === "specific_only" || subSlot === "no_substitutions" || subSlot === "contact_me"
            ? subSlot
            : "best_match";
        const result = await buildDoorDashGroceryDraft({
          userId,
          handoffMode,
          substitutionPolicy,
          deliveryAddress: asString(slots.deliveryAddress) ?? null,
          storePreference: asString(slots.storePreference) ?? null,
          source: "siri",
        });
        if (result.status === "not_configured") {
          return { status: "needs_confirmation", spokenReply: result.spokenReply };
        }
        if (result.itemCount === 0) {
          return {
            status: "needs_confirmation",
            spokenReply: result.spokenReply,
            deepLink: lifeflowLink("groceries"),
          };
        }
        return {
          status: "draft",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "doordash_draft",
          objectId: result.draftId,
          deepLink: result.deepLinkUrl ?? lifeflowLink(`doordash/draft/${result.draftId}`),
          data: {
            handoffMode: result.handoffMode,
            itemCount: result.itemCount,
            storeName: result.storeName,
            shareText: result.shareText,
          },
        };
      }

      case "create_task": {
        const title = asString(slots.title);
        if (!title) return { status: "needs_confirmation", spokenReply: "What's the task?" };
        const task = await tasks.createTask(userId, {
          title,
          dueAt: asDate(slots.dueDate),
          priority: asNumber(slots.priority),
          category: asString(slots.category),
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Added task: ${title}.`,
          objectType: "task",
          objectId: task.id,
          deepLink: lifeflowLink(`task/${task.id}`),
        };
      }

      case "create_reminder": {
        const title = asString(slots.title);
        const remindAt = asDate(slots.remindAt);
        if (!title || !remindAt) {
          return { status: "needs_confirmation", spokenReply: "When should I remind you?" };
        }
        const reminder = await reminders.createReminder(userId, { title, remindAt });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Reminder set for ${remindAt.toLocaleString()}.`,
          objectType: "reminder",
          objectId: reminder.id,
          deepLink: lifeflowLink(`task/${reminder.id}`),
        };
      }

      case "create_calendar_event":
      case "create_family_event": {
        const eventSlots: CreateEventSlots = {
          title: asString(slots.title) ?? null,
          startsAt: asString(slots.startsAt) ?? null,
          endsAt: asString(slots.endsAt) ?? null,
          location: asString(slots.location) ?? null,
          description: asString(slots.description) ?? null,
          attendees: Array.isArray(slots.attendees)
            ? (slots.attendees.filter((a) => typeof a === "string") as string[])
            : null,
          familyMember: asString(slots.familyMember) ?? null,
          audience: intent === "create_family_event" ? "family" : (asString(slots.audience) as "family" | "personal" | undefined) ?? "personal",
          durationMinutes: asNumber(slots.durationMinutes) ?? null,
        };
        const result = await createEventFromSlots(userId, eventSlots);
        if (result.status === "created") {
          return {
            status: "executed",
            spokenReply: classified.reply ?? result.spokenReply,
            objectType: "calendar_event",
            objectId: result.eventId,
            deepLink: lifeflowLink(`calendar/${result.eventId}`),
            data: {
              calendarId: result.calendarId,
              navigation: result.navigation,
              googleSync: result.google,
              attendeeCount: result.attendees?.filter((a) => a.kind === "resolved").length ?? 0,
            },
          };
        }
        return {
          status: "needs_confirmation",
          spokenReply: result.spokenReply,
          deepLink: lifeflowLink("ai"),
          data: {
            reason: result.status,
            needsEmailFor: result.needsEmailFor,
            inboxPayload: result.inboxPayload,
          },
        };
      }

      case "create_family_calendar": {
        const result = await createFamilyCalendar(userId, { name: asString(slots.name) ?? null });
        return {
          status: result.status === "created" ? "executed" : "error",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "calendar",
          objectId: result.familyCalendarId,
          deepLink: lifeflowLink("family"),
          data: { calendarId: result.calendarId },
        };
      }

      case "create_note": {
        const body = asString(slots.body) ?? rawText;
        const title = asString(slots.title);
        const note = await notes.createNote(userId, { title, body });
        return {
          status: "executed",
          spokenReply: classified.reply ?? "Note saved.",
          objectType: "note",
          objectId: note.id,
          deepLink: lifeflowLink(`note/${note.id}`),
        };
      }

      case "open_app_section": {
        const section = asString(slots.section) ?? "dashboard";
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Opening ${section}.`,
          deepLink: lifeflowLink(section),
          data: { section },
        };
      }

      case "search_in_app": {
        const section = asString(slots.section) ?? "dashboard";
        const query = asString(slots.query) ?? "";
        const path = query
          ? `${section}?q=${encodeURIComponent(query)}`
          : section;
        return {
          status: "executed",
          spokenReply: classified.reply ?? (query ? `Searching ${section} for ${query}.` : `Opening ${section}.`),
          deepLink: lifeflowLink(path),
          data: { section, query },
        };
      }

      case "mark_grocery_purchased": {
        const name = asString(slots.name);
        if (!name) {
          return { status: "needs_confirmation", spokenReply: "Which item should I mark purchased?" };
        }
        const result = await markPurchasedByName(userId, name, asString(slots.listId));
        if (result.status === "not_found") {
          return {
            status: "needs_confirmation",
            spokenReply: `I couldn't find "${name}" on any active grocery list.`,
            data: { name },
          };
        }
        if (result.status === "ambiguous") {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${result.candidates?.length} items matching "${name}". Which one?`,
            data: { name, candidates: result.candidates?.map((c) => ({ id: c.id, name: c.name })) },
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Marked "${result.matched?.name}" purchased.`,
          deepLink: lifeflowLink(`grocery/${result.matched?.id}`),
          objectType: "grocery_item",
          objectId: result.matched?.id,
          data: { itemId: result.matched?.id, name: result.matched?.name },
        };
      }

      case "complete_task": {
        const title = asString(slots.title);
        if (!title) {
          return { status: "needs_confirmation", spokenReply: "Which task should I complete?" };
        }
        const result = await completeTaskByTitle(userId, title);
        if (result.status === "not_found") {
          return {
            status: "needs_confirmation",
            spokenReply: `I couldn't find an open task matching "${title}".`,
            data: { title },
          };
        }
        if (result.status === "ambiguous") {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${result.candidates?.length} tasks matching "${title}". Which one?`,
            data: { title, candidates: result.candidates?.map((c) => ({ id: c.id, title: c.title })) },
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Marked "${result.matched?.title}" complete.`,
          deepLink: lifeflowLink(`tasks/${result.matched?.id}`),
          objectType: "task",
          objectId: result.matched?.id,
          data: { taskId: result.matched?.id, title: result.matched?.title },
        };
      }

      case "reschedule_event": {
        const title = asString(slots.title);
        const newStart = asDate(slots.newStart);
        const newEnd = asDate(slots.newEnd);
        if (!title || !newStart) {
          return {
            status: "needs_confirmation",
            spokenReply: "I need the event title and a new time to reschedule.",
          };
        }
        const matches = await findEventByTitle(userId, title, new Date(Date.now() - 24 * 60 * 60 * 1000));
        if (matches.length === 0) {
          return {
            status: "needs_confirmation",
            spokenReply: `I couldn't find an event matching "${title}".`,
            data: { title },
          };
        }
        if (matches.length > 1) {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${matches.length} events matching "${title}". Which one?`,
            data: { title, candidates: matches.map((m) => ({ id: m.id, title: m.title, startsAt: m.startsAt })) },
          };
        }
        const target = matches[0];
        const attendees = await listEventAttendees(target.id);
        if (attendees.length > 0) {
          await createPendingConfirmation(
            userId,
            "reschedule_event",
            { eventId: target.id, title: target.title, newStart: newStart.toISOString(), newEnd: newEnd?.toISOString() ?? null },
            target.id,
            "calendar_event",
          );
          return {
            status: "needs_confirmation",
            spokenReply: `"${target.title}" has ${attendees.length} attendee${attendees.length === 1 ? "" : "s"}. Confirm reschedule to ${newStart.toLocaleString()}? Say "yes, confirm" to proceed.`,
            data: {
              eventId: target.id,
              title: target.title,
              attendeeCount: attendees.length,
              newStart: newStart.toISOString(),
              requiresConfirm: true,
            },
          };
        }
        const updated = await rescheduleEvent(userId, target.id, newStart, newEnd);
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Moved "${target.title}" to ${newStart.toLocaleString()}.`,
          deepLink: lifeflowLink(`calendar/${target.id}`),
          objectType: "calendar_event",
          objectId: target.id,
          data: { eventId: target.id, title: target.title, newStart: updated?.startsAt, newEnd: updated?.endsAt },
        };
      }

      case "cancel_doordash_draft": {
        const merchant = asString(slots.merchant);
        const draftId = asString(slots.draftId);

        let target: { id: string; storeName: string | null } | null = null;
        if (draftId) {
          const [row] = await db
            .select({ id: doordashOrderDraftsTable.id, storeName: doordashOrderDraftsTable.storeName })
            .from(doordashOrderDraftsTable)
            .where(
              and(
                eq(doordashOrderDraftsTable.id, draftId),
                eq(doordashOrderDraftsTable.userId, userId),
                isNull(doordashOrderDraftsTable.deletedAt),
              ),
            );
          target = row ?? null;
        } else if (!merchant) {
          const latest = await getLatestDoorDashDraft(userId);
          if (latest) target = { id: latest.draft.id, storeName: latest.draft.storeName };
        } else {
          const candidates = await findActiveDraftByMerchant(userId, merchant);
          if (candidates.length === 1) {
            target = { id: candidates[0].id, storeName: candidates[0].storeName };
          } else if (candidates.length > 1) {
            return {
              status: "needs_confirmation",
              spokenReply: `I found ${candidates.length} active drafts matching "${merchant}". Which one?`,
              data: { candidates: candidates.map((c) => ({ id: c.id, storeName: c.storeName })) },
            };
          }
        }

        if (!target) {
          return {
            status: "needs_confirmation",
            spokenReply: merchant
              ? `I couldn't find an active DoorDash draft matching "${merchant}".`
              : "You don't have any active DoorDash drafts to cancel.",
          };
        }
        const label = target.storeName ?? "your DoorDash draft";
        await createPendingConfirmation(
          userId,
          "cancel_doordash_draft",
          { draftId: target.id, storeName: target.storeName },
          target.id,
          "doordash_draft",
        );
        return {
          status: "needs_confirmation",
          spokenReply: `Cancel ${label}? Say "yes, cancel it" to confirm.`,
          data: { draftId: target.id, storeName: target.storeName, requiresConfirm: true },
        };
      }

      case "delete_event": {
        const title = asString(slots.title);
        if (!title) {
          return { status: "needs_confirmation", spokenReply: "Which event should I delete?" };
        }
        const matches = await findEventByTitle(userId, title, new Date(Date.now() - 24 * 60 * 60 * 1000));
        if (matches.length === 0) {
          return { status: "needs_confirmation", spokenReply: `I couldn't find an event matching "${title}".` };
        }
        if (matches.length > 1) {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${matches.length} events matching "${title}". Which one?`,
            data: { candidates: matches.map((m) => ({ id: m.id, title: m.title, startsAt: m.startsAt })) },
          };
        }
        const target = matches[0];
        await createPendingConfirmation(
          userId,
          "delete_event",
          { eventId: target.id, title: target.title },
          target.id,
          "calendar_event",
        );
        return {
          status: "needs_confirmation",
          spokenReply: `Delete "${target.title}" from your calendar? Say "yes, delete it" to confirm.`,
          data: { eventId: target.id, title: target.title, requiresConfirm: true },
        };
      }

      case "delete_task": {
        const title = asString(slots.title);
        if (!title) {
          return { status: "needs_confirmation", spokenReply: "Which task should I delete?" };
        }
        const norm = title.trim().toLowerCase();
        const candidates = await db
          .select({ id: tasksTable.id, title: tasksTable.title })
          .from(tasksTable)
          .where(
            and(
              eq(tasksTable.userId, userId),
              isNull(tasksTable.deletedAt),
              drizzleSql`lower(${tasksTable.title}) like ${`%${norm}%`}`,
            ),
          )
          .limit(5);
        if (candidates.length === 0) {
          return { status: "needs_confirmation", spokenReply: `I couldn't find a task matching "${title}".` };
        }
        if (candidates.length > 1) {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${candidates.length} tasks matching "${title}". Which one?`,
            data: { candidates },
          };
        }
        const target = candidates[0];
        await createPendingConfirmation(
          userId,
          "delete_task",
          { taskId: target.id, title: target.title },
          target.id,
          "task",
        );
        return {
          status: "needs_confirmation",
          spokenReply: `Delete the task "${target.title}"? Say "yes, delete it" to confirm.`,
          data: { taskId: target.id, title: target.title, requiresConfirm: true },
        };
      }

      case "delete_reminder": {
        const title = asString(slots.title);
        if (!title) {
          return { status: "needs_confirmation", spokenReply: "Which reminder should I delete?" };
        }
        const norm = title.trim().toLowerCase();
        const candidates = await db
          .select({ id: remindersTable.id, title: remindersTable.title })
          .from(remindersTable)
          .where(
            and(
              eq(remindersTable.userId, userId),
              isNull(remindersTable.deletedAt),
              drizzleSql`lower(${remindersTable.title}) like ${`%${norm}%`}`,
            ),
          )
          .limit(5);
        if (candidates.length === 0) {
          return { status: "needs_confirmation", spokenReply: `I couldn't find a reminder matching "${title}".` };
        }
        if (candidates.length > 1) {
          return {
            status: "needs_confirmation",
            spokenReply: `I found ${candidates.length} reminders matching "${title}". Which one?`,
            data: { candidates },
          };
        }
        const target = candidates[0];
        await createPendingConfirmation(
          userId,
          "delete_reminder",
          { reminderId: target.id, title: target.title },
          target.id,
          "reminder",
        );
        return {
          status: "needs_confirmation",
          spokenReply: `Delete the reminder "${target.title}"? Say "yes, delete it" to confirm.`,
          data: { reminderId: target.id, title: target.title, requiresConfirm: true },
        };
      }

      case "show_family_schedule": {
        const memberName = asString(slots.memberName);
        if (!memberName) {
          return { status: "needs_confirmation", spokenReply: "Whose schedule should I show?" };
        }
        const norm = memberName.trim().toLowerCase();
        const [member] = await db
          .select({ id: familyMembersTable.id, name: familyMembersTable.name })
          .from(familyMembersTable)
          .where(
            and(
              eq(familyMembersTable.userId, userId),
              isNull(familyMembersTable.deletedAt),
              drizzleSql`lower(${familyMembersTable.name}) like ${`%${norm}%`}`,
            ),
          )
          .limit(1);
        if (!member) {
          return {
            status: "needs_confirmation",
            spokenReply: `I don't have a family member named "${memberName}" on file.`,
            data: { memberName },
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Opening ${member.name}'s schedule.`,
          deepLink: lifeflowLink(`today/family/${member.id}`),
          objectType: "family_member",
          objectId: member.id,
          data: { familyMemberId: member.id, name: member.name },
        };
      }

      case "waze_navigate": {
        const destination = asString(slots.destination);
        if (!destination) {
          return { status: "needs_confirmation", spokenReply: "Where would you like to navigate?" };
        }
        const waze = buildWazeLink({ address: destination });
        if (!waze) {
          return { status: "error", spokenReply: "I couldn't build a Waze link for that address." };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Opening Waze to ${destination}.`,
          deepLink: waze,
          data: { destination },
        };
      }

      case "waze_next_event": {
        const filter = asString(slots.filterTitle);
        const next = await findNextEventWithLocation(userId, filter);
        if (!next) {
          return {
            status: "executed",
            spokenReply: filter
              ? `I couldn't find an upcoming event matching ${filter}.`
              : "I couldn't find an upcoming event with a location.",
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Opening Waze to ${next.title}.`,
          objectType: "calendar_event",
          objectId: next.eventId,
          deepLink: next.wazeUrl,
          data: { eventTitle: next.title, location: next.location, lifeflowLink: lifeflowLink(`calendar/${next.eventId}`) },
        };
      }

      case "waze_family_pickup": {
        const filter = asString(slots.filterTitle);
        const next = await findNextEventWithLocation(userId, filter);
        if (!next) {
          return {
            status: "executed",
            spokenReply: "I couldn't find a pickup location on your calendar.",
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Opening Waze to the pickup location.`,
          objectType: "calendar_event",
          objectId: next.eventId,
          deepLink: next.wazeUrl,
          data: { eventTitle: next.title, location: next.location, lifeflowLink: lifeflowLink(`family/${next.eventId}`) },
        };
      }

      case "navigate_to": {
        const destination = asString(slots.destination) ?? asString(slots.address);
        const provider = asString(slots.provider) as NavProvider | undefined;
        if (!destination) {
          return { status: "needs_confirmation", spokenReply: "Where would you like to navigate?" };
        }
        const r = await runNavigation(userId, { address: destination, providerOverride: provider ?? null }, "siri");
        return r.status === "ok"
          ? { status: "executed", spokenReply: classified.reply ?? r.spokenReply, deepLink: r.deepLinkUrl ?? undefined, data: { provider: r.provider, resolvedFrom: r.destination?.resolvedFrom } }
          : { status: "needs_confirmation", spokenReply: r.spokenReply };
      }

      case "navigate_to_alias": {
        const alias = asString(slots.alias);
        const provider = asString(slots.provider) as NavProvider | undefined;
        if (!alias) {
          return { status: "needs_confirmation", spokenReply: "Which place do you want to navigate to?" };
        }
        const r = await runNavigation(userId, { alias, providerOverride: provider ?? null }, "siri");
        if (r.status !== "ok") {
          return { status: "needs_confirmation", spokenReply: `I don't have a place saved as "${alias}" yet. Want to save one?` };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? r.spokenReply,
          deepLink: r.deepLinkUrl ?? undefined,
          data: { provider: r.provider, resolvedFrom: r.destination?.resolvedFrom },
        };
      }

      case "navigate_next_event": {
        const filter = asString(slots.filterTitle);
        const provider = asString(slots.provider) as NavProvider | undefined;
        const r = await runNavigation(
          userId,
          { useNextEvent: true, filterTitle: filter ?? null, providerOverride: provider ?? null },
          "siri",
        );
        if (r.status !== "ok") {
          return {
            status: "executed",
            spokenReply: filter
              ? `I couldn't find an upcoming event matching ${filter}.`
              : "I couldn't find an upcoming event with a location.",
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? r.spokenReply,
          objectType: r.destination?.sourceObjectType ?? undefined,
          objectId: r.destination?.sourceObjectId ?? undefined,
          deepLink: r.deepLinkUrl ?? undefined,
          data: { provider: r.provider, eventTitle: r.destination?.label, location: r.destination?.address },
        };
      }

      case "navigate_family_pickup": {
        const filter = asString(slots.filterTitle);
        const provider = asString(slots.provider) as NavProvider | undefined;
        const r = await runNavigation(
          userId,
          { useFamilyPickup: true, filterTitle: filter ?? null, providerOverride: provider ?? null },
          "siri",
        );
        if (r.status !== "ok") {
          return { status: "executed", spokenReply: "I couldn't find a pickup location on your calendar." };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? r.spokenReply,
          objectType: r.destination?.sourceObjectType ?? undefined,
          objectId: r.destination?.sourceObjectId ?? undefined,
          deepLink: r.deepLinkUrl ?? undefined,
          data: { provider: r.provider, eventTitle: r.destination?.label, location: r.destination?.address },
        };
      }

      case "navigate_doordash_pickup": {
        const provider = asString(slots.provider) as NavProvider | undefined;
        const r = await runNavigation(userId, { useDoordashPickup: true, providerOverride: provider ?? null }, "siri");
        if (r.status !== "ok") {
          return { status: "executed", spokenReply: "I couldn't find a recent DoorDash pickup address." };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? r.spokenReply,
          objectType: r.destination?.sourceObjectType ?? undefined,
          objectId: r.destination?.sourceObjectId ?? undefined,
          deepLink: r.deepLinkUrl ?? undefined,
          data: { provider: r.provider, location: r.destination?.address },
        };
      }

      case "save_location": {
        const label = asString(slots.label);
        const address = asString(slots.address);
        if (!label || !address) {
          return { status: "needs_confirmation", spokenReply: "I need a label and an address to save." };
        }
        const row = await createSavedLocation(
          userId,
          {
            label,
            address,
            category: asString(slots.category) ?? null,
            isFavorite: slots.isFavorite === true,
          },
          "siri",
        );
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Saved ${label}.`,
          objectType: "saved_location",
          objectId: row.id,
          deepLink: lifeflowLink("settings/locations"),
        };
      }

      case "save_location_alias": {
        const alias = asString(slots.alias);
        if (!alias) {
          return { status: "needs_confirmation", spokenReply: "What should I call this place?" };
        }
        const savedLocationId = asString(slots.savedLocationId);
        const address = asString(slots.address);
        if (!savedLocationId && !address) {
          return { status: "needs_confirmation", spokenReply: "Which place should this alias point to?" };
        }
        try {
          const row = await createAlias(
            userId,
            { alias, savedLocationId: savedLocationId ?? null, address: address ?? null },
            "siri",
          );
          return {
            status: "executed",
            spokenReply: classified.reply ?? `Got it — "${alias}" is saved.`,
            objectType: "location_alias",
            objectId: row.id,
            deepLink: lifeflowLink("settings/locations"),
          };
        } catch (err) {
          const direct = typeof err === "object" && err !== null ? (err as { code?: unknown }).code : undefined;
          const cause = typeof err === "object" && err !== null ? (err as { cause?: unknown }).cause : undefined;
          const causeCode =
            cause && typeof cause === "object" ? (cause as { code?: unknown }).code : undefined;
          if (direct === "23505" || causeCode === "23505") {
            return { status: "needs_confirmation", spokenReply: `You already have an alias called "${alias}".` };
          }
          return { status: "error", spokenReply: "I couldn't save that alias. Please try again." };
        }
      }

      case "set_navigation_preference": {
        const allowed = ["waze", "google_maps", "apple_maps"] as const;
        const travel = ["driving", "walking", "bicycling", "transit"] as const;
        const preferred = asString(slots.preferredProvider);
        const fallback = asString(slots.fallbackProvider);
        const travelMode = asString(slots.travelMode);
        const patch: Record<string, string> = {};
        if (preferred && (allowed as readonly string[]).includes(preferred)) patch.preferredProvider = preferred;
        if (fallback && (allowed as readonly string[]).includes(fallback)) patch.fallbackProvider = fallback;
        if (travelMode && (travel as readonly string[]).includes(travelMode)) patch.travelMode = travelMode;
        if (Object.keys(patch).length === 0) {
          return { status: "needs_confirmation", spokenReply: "What navigation preference should I update?" };
        }
        const pref = await upsertNavPreference(userId, patch as Partial<{ preferredProvider: NavProvider; fallbackProvider: NavProvider; travelMode: "driving" | "walking" | "bicycling" | "transit" }>, "siri");
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Navigation preference updated.`,
          deepLink: lifeflowLink("settings/navigation"),
          data: { preference: pref },
        };
      }

      case "ask_today":
      case "daily_briefing":
      case "kids_briefing":
      case "order_briefing":
      case "doordash_drafts_briefing":
      case "reminders_alarms_briefing":
      case "leave_soon_briefing": {
        const scopeMap: Record<string, "full" | "kids" | "orders" | "doordash_drafts" | "reminders_alarms" | "leave_soon"> = {
          ask_today: "full",
          daily_briefing: "full",
          kids_briefing: "kids",
          order_briefing: "orders",
          doordash_drafts_briefing: "doordash_drafts",
          reminders_alarms_briefing: "reminders_alarms",
          leave_soon_briefing: "leave_soon",
        };
        const scope = scopeMap[intent] ?? "full";
        const briefing = await buildDailyBriefing(userId, { scope });
        const deepLinkMap: Record<string, string> = {
          full: lifeflowLink("today"),
          kids: lifeflowLink("today/kids"),
          orders: lifeflowLink("today/orders"),
          doordash_drafts: lifeflowLink("doordash/drafts"),
          reminders_alarms: lifeflowLink("today/reminders"),
          leave_soon: briefing.leaveSoon
            ? briefing.leaveSoon.nav?.waze ?? briefing.leaveSoon.nav?.googleMaps ?? lifeflowLink(`calendar/${briefing.leaveSoon.id}`)
            : lifeflowLink("today"),
        };
        return {
          status: "executed",
          spokenReply: briefing.spokenReply,
          deepLink: deepLinkMap[scope],
          data: {
            scope,
            summary: briefing.summary,
            nextNavigation: briefing.nextNavigation
              ? {
                  eventId: briefing.nextNavigation.id,
                  title: briefing.nextNavigation.title,
                  startsAt: briefing.nextNavigation.startsAt,
                  location: briefing.nextNavigation.location,
                  leaveBy: briefing.nextNavigation.leaveBy,
                  waze: briefing.nextNavigation.nav?.waze ?? null,
                  googleMaps: briefing.nextNavigation.nav?.googleMaps ?? null,
                }
              : null,
            leaveSoon: briefing.leaveSoon
              ? {
                  eventId: briefing.leaveSoon.id,
                  title: briefing.leaveSoon.title,
                  leaveBy: briefing.leaveSoon.leaveBy,
                  location: briefing.leaveSoon.location,
                  waze: briefing.leaveSoon.nav?.waze ?? null,
                  googleMaps: briefing.leaveSoon.nav?.googleMaps ?? null,
                }
              : null,
          },
        };
      }

      case "doordash_restaurant_order":
      case "doordash_grocery_order":
      case "doordash_convenience_order":
      case "doordash_retail_order":
      case "doordash_pharmacy_order":
      case "doordash_household_order":
      case "doordash_cart_handoff": {
        const verticalMap: Record<string, DoorDashVertical> = {
          doordash_restaurant_order: "restaurant",
          doordash_grocery_order: "grocery",
          doordash_convenience_order: "convenience",
          doordash_retail_order: "retail",
          doordash_pharmacy_order: "pharmacy",
          doordash_household_order: "household",
          doordash_cart_handoff: "restaurant",
        };
        const slotItems = Array.isArray(slots.items)
          ? (slots.items as Array<{
              name?: string;
              quantity?: number;
              modifiers?: Array<string | { name: string; quantity?: number }>;
              specialInstructions?: string;
            }>).filter((it) => typeof it?.name === "string" && it.name.length > 0)
          : [];
        const result = await createRestaurantOrderDraft({
          userId,
          text: rawText,
          source: "siri",
          vertical: verticalMap[intent],
          deliveryAddress: asString(slots.deliveryAddress) ?? null,
          preParsed:
            slotItems.length > 0
              ? {
                  merchantName: asString(slots.merchantName) ?? null,
                  merchantCategory: verticalMap[intent],
                  items: slotItems.map((it) => ({
                    name: String(it.name),
                    quantity: typeof it.quantity === "number" ? it.quantity : 1,
                    modifiers: Array.isArray(it.modifiers)
                      ? it.modifiers.map((m) =>
                          typeof m === "string"
                            ? { name: m, quantity: 1 }
                            : { name: m.name, quantity: m.quantity ?? 1 },
                        )
                      : [],
                    specialInstructions: it.specialInstructions ?? null,
                  })),
                  deliveryAddress: asString(slots.deliveryAddress) ?? null,
                  notes: asString(slots.notes) ?? null,
                  substitutionPolicy: asString(slots.substitutionPolicy) ?? null,
                  budgetCents: asNumber(slots.budgetCents) ?? null,
                }
              : undefined,
        });
        return {
          status: "draft",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "doordash_draft",
          objectId: result.draftId,
          deepLink: result.deepLinkUrl,
          data: {
            vertical: result.vertical,
            itemCount: result.itemCount,
            matchedCount: result.matchedCount,
            unmatchedCount: result.unmatchedCount,
            storeName: result.storeName,
            deliveryAddress: result.deliveryAddress,
            deliveryAddressId: result.deliveryAddressId,
          },
        };
      }

      case "doordash_reorder": {
        const templateId = asString(slots.templateId);
        if (templateId) {
          const tpl = await createOrderFromTemplate(userId, templateId, "siri");
          if (!tpl) {
            return {
              status: "needs_confirmation",
              spokenReply: "I couldn't find that reorder template.",
            };
          }
          return {
            status: "draft",
            spokenReply: classified.reply ?? tpl.spokenReply,
            objectType: "doordash_draft",
            objectId: tpl.draftId,
            deepLink: tpl.deepLinkUrl,
            data: {
              vertical: tpl.vertical,
              itemCount: tpl.itemCount,
              storeName: tpl.storeName,
              templateId,
            },
          };
        }
        const result = await executeDoorDashReorder(userId);
        if (!result) {
          return {
            status: "needs_confirmation",
            spokenReply: "I couldn't find a previous DoorDash order to reorder.",
          };
        }
        return {
          status: "draft",
          spokenReply:
            classified.reply ??
            `Reordered ${result.itemCount} item${result.itemCount === 1 ? "" : "s"}${result.storeName ? ` from ${result.storeName}` : ""}. Open DoorDash to confirm.`,
          objectType: "doordash_draft",
          objectId: result.draftId,
          deepLink: result.deepLinkUrl,
        };
      }

      case "save_doordash_address": {
        const line1 = asString(slots.line1) ?? asString(slots.address);
        if (!line1) {
          return { status: "needs_confirmation", spokenReply: "What address should I save?" };
        }
        const addr = await createDoorDashAddress(
          userId,
          {
            label: asString(slots.label) ?? null,
            line1,
            line2: asString(slots.line2) ?? null,
            city: asString(slots.city) ?? null,
            region: asString(slots.region) ?? null,
            postalCode: asString(slots.postalCode) ?? null,
            country: asString(slots.country) ?? "US",
            isDefault: Boolean(slots.isDefault),
            instructions: asString(slots.instructions) ?? null,
          },
          "siri",
        );
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Saved ${addr.label ?? "address"}.`,
          objectType: "doordash_address",
          objectId: addr.id,
          deepLink: lifeflowLink("doordash"),
          data: { isDefault: addr.isDefault === 1 },
        };
      }

      case "save_doordash_favorite": {
        const name = asString(slots.name) ?? asString(slots.merchantName);
        if (!name) {
          return { status: "needs_confirmation", spokenReply: "Which restaurant should I favorite?" };
        }
        const fav = await createDoorDashFavorite(
          userId,
          {
            name,
            vertical: asString(slots.vertical) ?? "restaurant",
            deepLinkUrl: asString(slots.deepLinkUrl) ?? null,
            rank: asNumber(slots.rank) ?? 0,
          },
          "siri",
        );
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Saved ${name} as a favorite.`,
          objectType: "doordash_favorite",
          objectId: fav.id,
          deepLink: lifeflowLink("doordash"),
        };
      }

      case "save_doordash_template": {
        const name = asString(slots.name) ?? "My DoorDash order";
        const tpl = await createReorderTemplateFromLatestDraft(userId, name, "siri");
        if (!tpl) {
          return {
            status: "needs_confirmation",
            spokenReply: "I couldn't find a recent DoorDash draft to save.",
          };
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Saved "${name}" as a reorder template.`,
          objectType: "doordash_template",
          objectId: tpl.id,
          deepLink: lifeflowLink("doordash"),
          data: { templateId: tpl.id, name },
        };
      }

      case "doordash_order_status": {
        const last = await getLatestDraft(userId);
        if (!last) {
          return { status: "executed", spokenReply: "You don't have any recent DoorDash drafts." };
        }
        const link = buildDeepLink(last.draft.storeId, last.draft.storeName);
        return {
          status: "executed",
          spokenReply: `Your latest draft is for ${last.draft.storeName ?? "DoorDash"} with ${last.items.length} item${last.items.length === 1 ? "" : "s"}.`,
          objectType: "doordash_draft",
          objectId: last.draft.id,
          deepLink: link,
        };
      }

      case "set_alarm": {
        const at = asDate(slots.at);
        if (!at) return { status: "needs_confirmation", spokenReply: "What time should I set the alarm for?" };
        const label = asString(slots.label) ?? "Alarm";
        const alarm = await alarms.createAlarm(userId, { label, triggerAt: at, source: "siri" });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Alarm set for ${at.toLocaleString()}.`,
          objectType: "alarm",
          objectId: alarm.id,
          deepLink: lifeflowLink(`alarm/${alarm.id}`),
          data: { triggerAt: at.toISOString(), label },
        };
      }

      case "set_timer": {
        const durRaw = asNumber(slots.durationSeconds);
        if (!durRaw || durRaw <= 0) {
          return { status: "needs_confirmation", spokenReply: "How long should the timer run?" };
        }
        // Clamp to [1s, 24h] to match POST /api/timers route validation.
        const dur = Math.max(1, Math.min(24 * 60 * 60, Math.floor(durRaw)));
        const label = asString(slots.label);
        const timer = await timers.createTimer(userId, { label, durationSeconds: dur, source: "siri" });
        const minutes = Math.round(dur / 60);
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Timer set for ${minutes} minute${minutes === 1 ? "" : "s"}.`,
          objectType: "timer",
          objectId: timer.id,
          deepLink: lifeflowLink(`timer/${timer.id}`),
          data: { durationSeconds: dur, expiresAt: timer.expiresAt.toISOString() },
        };
      }

      case "reminder_leave_early": {
        const leadRaw = asNumber(slots.leadMinutes) ?? 20;
        // Clamp lead time to [1 minute, 24 hours].
        const lead = Math.max(1, Math.min(24 * 60, Math.floor(leadRaw)));
        const filter = asString(slots.filterTitle);
        const next = await findNextEventWithLocation(userId, filter ?? undefined);
        if (!next) {
          return {
            status: "executed",
            spokenReply: filter
              ? `I couldn't find an upcoming event matching ${filter}.`
              : "I couldn't find an upcoming event with a location.",
          };
        }
        const remindAt = new Date(next.startsAt.getTime() - lead * 60 * 1000);
        if (remindAt.getTime() <= Date.now()) {
          return {
            status: "executed",
            spokenReply: `${next.title} is too soon — leaving now would be late by ${lead} minutes.`,
          };
        }
        const reminder = await reminders.createReminder(userId, {
          title: `Leave for ${next.title}`,
          message: `Leave ${lead} minutes early to reach ${next.location}`,
          remindAt,
          linkedObjectType: "calendar_event",
          linkedObjectId: next.eventId,
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `I'll remind you ${lead} minutes before ${next.title}.`,
          objectType: "reminder",
          objectId: reminder.id,
          deepLink: lifeflowLink(`task/${reminder.id}`),
          data: { remindAt: remindAt.toISOString(), leadMinutes: lead, eventTitle: next.title },
        };
      }

      case "reminder_doordash_ready": {
        const etaRaw = asNumber(slots.etaMinutes) ?? 30;
        // Clamp ETA to [1 minute, 6 hours] — DoorDash never quotes longer.
        const eta = Math.max(1, Math.min(6 * 60, Math.floor(etaRaw)));
        const last = await getLatestDraft(userId);
        const remindAt = new Date(Date.now() + eta * 60 * 1000);
        const reminder = await reminders.createReminder(userId, {
          title: "DoorDash order may be ready",
          message: last?.draft.storeName
            ? `${last.draft.storeName} estimated ready in ${eta} minutes`
            : `Estimated ready in ${eta} minutes`,
          remindAt,
          linkedObjectType: "doordash_draft",
          linkedObjectId: last?.draft.id ?? undefined,
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `I'll remind you in about ${eta} minutes when your DoorDash order should be ready.`,
          objectType: "reminder",
          objectId: reminder.id,
          deepLink: lifeflowLink(`task/${reminder.id}`),
          data: { remindAt: remindAt.toISOString(), etaMinutes: eta },
        };
      }

      case "meal_plan_request":
      case "recipe_request":
      case "suggest_meal": {
        const filters = {
          ingredient: asString(slots.ingredient) ?? null,
          kidFriendly: slots.kidFriendly === true,
          maxBudgetCents: asNumber(slots.maxBudgetCents) ?? null,
          mealType: asString(slots.mealType) ?? null,
        };
        const result = await runMealAgent(userId, rawText, filters);
        // Force the mode when the explicit cook/recipe intents are used; only
        // suggest_meal honors the LLM heuristic from the raw text.
        const mode =
          intent === "meal_plan_request" || intent === "recipe_request" ? "cook" : result.mode;
        return {
          status: mode === "ambiguous" ? "needs_confirmation" : "executed",
          spokenReply: classified.reply ?? result.spokenReply,
          deepLink: lifeflowLink("meals"),
          data: {
            mode,
            filters: result.filters,
            cook: result.suggestions.cook,
            order: result.suggestions.order,
            options: result.options,
            rationale: result.suggestions.rationale,
          },
        };
      }

      case "add_missing_ingredients_to_groceries": {
        const recipeId = asString(slots.recipeId);
        const phrase = asString(slots.recipePhrase) ?? rawText;
        const targetId = recipeId ?? (await findRecipeIdByPhrase(userId, phrase));
        if (!targetId) {
          return {
            status: "needs_confirmation",
            spokenReply: "Which recipe should I check for missing ingredients?",
          };
        }
        const result = await pushMissingToGroceries(userId, targetId, "siri");
        if (!result) {
          return { status: "needs_confirmation", spokenReply: "I couldn't find that recipe." };
        }
        if (result.status === "nothing_missing") {
          return {
            status: "executed",
            spokenReply: classified.reply ?? "You already have everything for that recipe.",
            deepLink: lifeflowLink("groceries"),
          };
        }
        return {
          status: "executed",
          spokenReply:
            classified.reply ??
            `Added ${result.addedCount} missing ingredient${result.addedCount === 1 ? "" : "s"} to your grocery list.`,
          objectType: "grocery_list",
          objectId: result.listId,
          deepLink: lifeflowLink(`grocery/list/${result.listId}`),
          data: { addedCount: result.addedCount, missing: result.missing },
        };
      }

      case "add_missing_ingredients_to_doordash": {
        const recipeId = asString(slots.recipeId);
        const phrase = asString(slots.recipePhrase) ?? rawText;
        const targetId = recipeId ?? (await findRecipeIdByPhrase(userId, phrase));
        if (!targetId) {
          return {
            status: "needs_confirmation",
            spokenReply: "Which recipe should I DoorDash the missing ingredients for?",
          };
        }
        const result = await pushMissingToDoordash(userId, targetId, {
          deliveryAddress: asString(slots.deliveryAddress) ?? null,
          source: "siri",
        });
        if (!result) {
          return { status: "needs_confirmation", spokenReply: "I couldn't find that recipe." };
        }
        if (result.status === "nothing_missing") {
          return {
            status: "executed",
            spokenReply: classified.reply ?? result.spokenReply,
            deepLink: lifeflowLink("groceries"),
          };
        }
        return {
          status: "draft",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "doordash_draft",
          objectId: result.draftId ?? undefined,
          deepLink: result.deepLinkUrl ?? lifeflowLink("doordash"),
          data: {
            itemCount: result.itemCount,
            storeName: result.storeName,
            missing: result.missing,
          },
        };
      }

      case "scan_fridge": {
        // The scan itself is captured client-side (mobile camera + on-device or
        // AI vision). Voice just opens the scanner — the mobile app POSTs
        // /api/pantry/scans when finished.
        return {
          status: "executed",
          spokenReply: classified.reply ?? "Opening your fridge scanner.",
          deepLink: lifeflowLink("pantry/scan"),
          data: { action: "open_scanner" },
        };
      }

      case "cook_with_what_i_have": {
        const ingredient = asString(slots.ingredient) ?? null;
        const result = await findCookableRecipes(userId, { ingredient, limit: 50 });
        const top = [...result.cookableNow, ...result.almostCookable].slice(0, 3);
        let reply: string;
        if (result.cookableNow.length > 0) {
          reply = `You can make ${top.map((r) => r.name).slice(0, 2).join(" or ")} right now.`;
        } else if (result.almostCookable.length > 0) {
          const first = result.almostCookable[0];
          if (first) {
            reply = `You're close on ${first.name} — only missing ${first.missingCount} ingredient${first.missingCount === 1 ? "" : "s"}.`;
          } else {
            reply = "I couldn't find anything you can make right now.";
          }
        } else {
          reply = "I couldn't find anything you can make right now — try scanning your fridge first.";
        }
        return {
          status: "executed",
          spokenReply: classified.reply ?? reply,
          deepLink: lifeflowLink("meals/cookable"),
          data: {
            cookableNow: result.cookableNow,
            almostCookable: result.almostCookable,
            totalScanned: result.totalScanned,
            top,
          },
        };
      }

      case "order_similar_meal": {
        const recipeId = asString(slots.recipeId);
        const phrase = asString(slots.recipePhrase) ?? rawText;
        const result = await orderSimilarMeal(userId, {
          recipeId: recipeId ?? null,
          recipePhrase: phrase ?? null,
          rawText,
          deliveryAddress: asString(slots.deliveryAddress) ?? null,
          source: "siri",
        });
        if (result.status === "needs_confirmation") {
          return { status: "needs_confirmation", spokenReply: result.spokenReply };
        }
        return {
          status: "draft",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "doordash_draft",
          objectId: result.draftId,
          deepLink: result.deepLinkUrl ?? lifeflowLink("doordash"),
          data: {
            storeName: result.storeName,
            itemCount: result.itemCount,
            similarTo: result.similarTo,
          },
        };
      }

      case "remember_preference": {
        const category = asString(slots.category);
        const key = asString(slots.key);
        const value = slots.value;
        const label = asString(slots.label);
        if (!category || !key || value === undefined || value === null) {
          return {
            status: "needs_confirmation",
            spokenReply: "Tell me what to remember and the category to file it under.",
          };
        }
        const saved = await upsertLearned(userId, {
          category,
          key,
          value,
          label,
          source: "explicit",
          confidence: 1.0,
          rowSource: "siri",
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Got it. I'll remember "${label ?? key}".`,
          objectType: "learned_preference",
          objectId: saved.id,
          deepLink: lifeflowLink("settings/memory"),
          data: { id: saved.id, category, key },
        };
      }

      case "forget_preference": {
        const category = asString(slots.category);
        const key = asString(slots.key);
        const phrase = asString(slots.phrase);
        if (!category && !key && !phrase) {
          return {
            status: "needs_confirmation",
            spokenReply: "Which preference should I forget?",
          };
        }
        const all = await listLearned(userId, { category });
        const norm = (s: string) => s.toLowerCase().trim();
        const matches = all.filter((row) => {
          if (key && norm(row.key).includes(norm(key))) return true;
          if (phrase) {
            const blob = `${row.category} ${row.key} ${row.value.label ?? ""}`.toLowerCase();
            if (blob.includes(norm(phrase))) return true;
          }
          return key || phrase ? false : true;
        });
        if (matches.length === 0) {
          return { status: "needs_confirmation", spokenReply: "I couldn't find a learned preference matching that." };
        }
        await createPendingConfirmation(
          userId,
          "forget_preference",
          { matchIds: matches.map((m) => m.id) },
        );
        return {
          status: "needs_confirmation",
          spokenReply: matches.length === 1
            ? `Forget "${matches[0].value.label ?? matches[0].key}"? Say "yes, forget it" to confirm.`
            : `Forget ${matches.length} learned preferences? Say "yes, forget it" to confirm.`,
          data: {
            requiresConfirm: true,
            candidates: matches.map((m) => ({ id: m.id, category: m.category, key: m.key, label: m.value.label })),
          },
        };
      }

      case "set_usual_order": {
        const mealType = asString(slots.mealType) ?? "dinner";
        const merchant = asString(slots.merchant);
        const items = Array.isArray(slots.items)
          ? (slots.items as unknown[]).map((x) => String(x).trim()).filter(Boolean)
          : undefined;
        if (!merchant) {
          return { status: "needs_confirmation", spokenReply: "Which merchant should I set as your usual?" };
        }
        const saved = await upsertLearned(userId, {
          category: "usual_order",
          key: mealType,
          value: { merchant, items: items ?? [] },
          label: `Usual ${mealType.replace(/_/g, " ")}: ${merchant}`,
          source: "explicit",
          confidence: 1.0,
          rowSource: "siri",
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Saved ${merchant} as your usual ${mealType.replace(/_/g, " ")}.`,
          objectType: "learned_preference",
          objectId: saved.id,
          deepLink: lifeflowLink("settings/memory"),
          data: { id: saved.id, mealType, merchant },
        };
      }

      case "running_late":
      case "whats_my_situation":
      case "optimize_my_day": {
        const triggerMap = {
          running_late: "running_late",
          whats_my_situation: "whats_my_situation",
          optimize_my_day: "optimize_my_day",
        } as const;
        const result = await runOrchestration(userId, {
          trigger: triggerMap[intent],
          text: rawText,
          eventQuery:
            intent === "running_late" ? asString(slots.eventTitle) ?? null : null,
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? result.spokenReply,
          objectType: "orchestration_situation",
          objectId: result.situationId,
          deepLink: result.deepLink ?? lifeflowLink("timeline"),
          data: {
            trigger: result.trigger,
            contextSummary: result.contextSummary,
            suggestedActions: result.suggestedActions,
            payload: result.payload,
          },
        };
      }

      case "unknown":
      default:
        return {
          status: "unknown",
          spokenReply: classified.reply ?? "Sorry, I didn't catch that.",
        };
    }
  } catch (err) {
    return {
      status: "error",
      spokenReply: "Something went wrong while doing that.",
      data: { error: err instanceof Error ? err.message : String(err) },
    };
  }
}
