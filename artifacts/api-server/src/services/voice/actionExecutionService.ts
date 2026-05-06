/**
 * Bridges the classified Siri intent to a real domain service.
 * Execution rules (must hold):
 *   - Grocery / tasks / reminders / notes / calendar — auto-create when slots are sufficient.
 *   - DoorDash orders — create a DRAFT only and return a deep link. Never auto-submit checkout.
 *   - Email — never auto-send (no email send intent in router).
 *   - Deletions — require explicit confirmation (no delete intent here).
 */
import * as grocery from "../groceryService";
import * as tasks from "../taskService";
import * as reminders from "../reminderService";
import * as notes from "../noteService";
import { executeDoorDashVoiceOrder, executeDoorDashReorder } from "../doordash/doordashVoiceAgent";
import { getLatestDraft } from "../doordash/doordashCartDraftService";
import { buildDeepLink } from "../doordash/doordashHandoffService";
import { buildWazeLink, findNextEventWithLocation } from "./wazeService";
import type { ClassifiedCommand, Intent } from "./siriCommandService";

const APP_SCHEME = "lifeflow";
const lifeflowLink = (path: string) => `${APP_SCHEME}://${path.replace(/^\//, "")}`;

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

export async function executeIntent(
  userId: string,
  rawText: string,
  classified: ClassifiedCommand,
): Promise<ExecutionResult> {
  const slots = classified.slots ?? {};
  const intent: Intent = classified.intent;

  try {
    switch (intent) {
      case "add_grocery_item": {
        const name = asString(slots.name);
        if (!name) return { status: "needs_confirmation", spokenReply: "What item should I add?" };
        const list = await grocery.getOrCreateDefaultList(userId);
        const item = await grocery.createGroceryItem(userId, {
          listId: list.id,
          name,
          quantity: asNumber(slots.quantity) ?? 1,
          unit: asString(slots.unit),
        });
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Added ${name} to your grocery list.`,
          objectType: "grocery_item",
          objectId: item.id,
          deepLink: lifeflowLink(`grocery/${item.id}`),
          data: { name, listId: list.id },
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
        // Calendar events come from Google sync; without a write integration
        // we create a task with a due date as a stand-in so nothing is lost.
        const title = asString(slots.title);
        const startsAt = asDate(slots.startsAt);
        if (!title) return { status: "needs_confirmation", spokenReply: "What's the event?" };
        const task = await tasks.createTask(userId, {
          title,
          dueAt: startsAt,
          category: intent === "create_family_event" ? "family" : "calendar",
        });
        const linkPath = intent === "create_family_event" ? `family/${task.id}` : `calendar/${task.id}`;
        return {
          status: "executed",
          spokenReply: classified.reply ?? `Created your ${intent === "create_family_event" ? "family" : "calendar"} event.`,
          objectType: "task",
          objectId: task.id,
          deepLink: lifeflowLink(linkPath),
          data: { stagedAs: "task", startsAt: startsAt?.toISOString() ?? null },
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

      case "ask_today":
      case "daily_briefing": {
        return {
          status: "executed",
          spokenReply: classified.reply ?? "Here's your day at a glance — open LifeFlow to see the full briefing.",
          deepLink: lifeflowLink("today"),
        };
      }

      case "doordash_restaurant_order":
      case "doordash_grocery_order":
      case "doordash_convenience_order":
      case "doordash_retail_order":
      case "doordash_cart_handoff": {
        const result = await executeDoorDashVoiceOrder(userId, rawText, {
          merchantName: asString(slots.merchantName) ?? null,
          merchantCategory: (asString(slots.merchantCategory) as "restaurant") ?? null,
          items: Array.isArray(slots.items) ? (slots.items as never) : [],
          deliveryAddress: asString(slots.deliveryAddress) ?? null,
          deliveryTime: asString(slots.deliveryTime) ?? null,
          substitutionPolicy: asString(slots.substitutionPolicy) ?? null,
          budgetCents: asNumber(slots.budgetCents) ?? null,
          notes: asString(slots.notes) ?? null,
          confidence: classified.confidence,
        });
        return {
          status: "draft",
          spokenReply:
            classified.reply ??
            `Draft ready${result.storeName ? ` for ${result.storeName}` : ""} with ${result.itemCount} item${result.itemCount === 1 ? "" : "s"}. Open DoorDash to confirm.`,
          objectType: "doordash_draft",
          objectId: result.draftId,
          deepLink: result.deepLinkUrl,
          data: { itemCount: result.itemCount, storeName: result.storeName },
        };
      }

      case "doordash_reorder": {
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

      case "meal_plan_request":
      case "recipe_request":
      case "set_alarm":
      case "set_timer": {
        return {
          status: "needs_confirmation",
          spokenReply: `${intent.replace(/_/g, " ")} isn't wired up yet — I captured the request.`,
          data: { intent, slots },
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
