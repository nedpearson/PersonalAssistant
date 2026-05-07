/**
 * Note → Calendar Event parser. Takes a free-form note body (e.g. "Dinner
 * with Sam Friday 7pm at Per Se") and extracts the calendar slots needed
 * by `createEventFromSlots`. Mirrors the slot shape the Siri Master Router
 * emits for `create_calendar_event`, so the result drops straight into the
 * existing calendar agent.
 *
 * The route layer is responsible for:
 *   - feeding the result into `createEventFromSlots`
 *   - returning a `needs_datetime` response when `startsAt` is null so the
 *     UI (mobile Alert / web modal) can prompt the user to pick a time.
 */
import { openai } from "@workspace/integrations-openai-ai-server";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq } from "drizzle-orm";

export interface ParsedNoteEventSlots {
  title: string | null;
  startsAt: string | null; // ISO8601
  endsAt: string | null;   // ISO8601
  location: string | null;
  audience: "personal" | "family" | null;
  durationMinutes: number | null;
  confidence: number;
}

const SYSTEM_PROMPT = `You extract calendar event details from a note body.
The note is a short free-form text the user wrote down (e.g. "Dinner with Sam Friday 7pm at Per Se", "follow up with dentist", "Call mom Saturday 10am").

Return STRICT JSON with this shape:
{
  "title": string | null,        // a concise event title (omit dates from the title)
  "startsAt": ISO8601 | null,    // resolved absolute start time, or null if the note has NO date/time
  "endsAt": ISO8601 | null,      // explicit end time if mentioned, else null
  "location": string | null,     // place name or address if mentioned
  "audience": "personal" | "family" | null,  // "family" if it mentions family/kids/spouse names like Jack, Sophie, mom, dad, the kids
  "durationMinutes": integer | null,
  "confidence": number           // 0..1 — how confident you are about startsAt
}

Rules:
- Resolve relative dates ("Friday", "tomorrow at 5", "next Tuesday 7pm") to absolute ISO8601 using the user's timezone.
- If the note has NO time information at all, return startsAt: null. Do NOT invent a time.
- If the note has a date but no time (e.g. "Dentist Friday"), return startsAt: null too — we want the user to pick a time.
- If the note isn't event-shaped at all (e.g. "buy milk", "remember to call accountant"), return title: null and startsAt: null.
- title should be human and short (e.g. "Dinner with Sam"), not the full note body.`;

async function loadUserTimezone(userId: string): Promise<string> {
  const [row] = await db
    .select({ timezone: usersTable.timezone })
    .from(usersTable)
    .where(eq(usersTable.id, userId))
    .limit(1);
  return row?.timezone || "UTC";
}

function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}
function asNumber(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function asAudience(v: unknown): "personal" | "family" | null {
  return v === "family" || v === "personal" ? v : null;
}
function asIso(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim()) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

export async function parseNoteForCalendar(
  userId: string,
  noteBody: string,
  noteTitle?: string | null,
): Promise<ParsedNoteEventSlots> {
  const text = [noteTitle?.trim(), noteBody.trim()].filter(Boolean).join("\n").trim();
  if (!text) {
    return {
      title: null, startsAt: null, endsAt: null, location: null,
      audience: null, durationMinutes: null, confidence: 0,
    };
  }

  const timezone = await loadUserTimezone(userId);
  const nowIso = new Date().toISOString();

  const completion = await openai.chat.completions.create({
    model: "gpt-5.4",
    max_completion_tokens: 512,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `User timezone: ${timezone}\nCurrent time: ${nowIso}\n\nNote:\n${text}`,
      },
    ],
    response_format: { type: "json_object" },
  });

  const raw = completion.choices[0]?.message?.content ?? "{}";
  let parsed: Record<string, unknown> = {};
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === "object") parsed = obj as Record<string, unknown>;
  } catch {
    /* fall through with empty parsed */
  }

  return {
    title: asString(parsed.title) ?? noteTitle?.trim() ?? null,
    startsAt: asIso(parsed.startsAt),
    endsAt: asIso(parsed.endsAt),
    location: asString(parsed.location),
    audience: asAudience(parsed.audience),
    durationMinutes: asNumber(parsed.durationMinutes),
    confidence: typeof parsed.confidence === "number" ? Math.max(0, Math.min(1, parsed.confidence)) : 0.5,
  };
}
