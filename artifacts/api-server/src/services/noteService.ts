import { db, notesTable, tasksTable } from "@workspace/db";
import type { Source } from "@workspace/db";
import { eq, and, isNull, desc } from "drizzle-orm";
import { logger } from "../lib/logger";
import { parseNoteForCalendar } from "./calendar/noteCalendarParserService";

/**
 * Run the calendar parser against a note's body and persist the result on
 * `notes.eventSuggestion`. Used by create/update so the UI can show an
 * inline "Looks like an appointment — add to calendar?" chip on the note
 * card without the user having to discover the Calendar button.
 *
 * Returns the updated note row (or null if the row no longer exists). On
 * parser error we leave the existing suggestion alone and return the row
 * unchanged so a flaky LLM call never blocks note save — the route layer
 * always falls back to the row it already has.
 */
export async function refreshNoteEventSuggestion(
  userId: string,
  noteId: string,
  body: string,
  title: string | null,
): Promise<typeof notesTable.$inferSelect | null> {
  let suggestion: typeof notesTable.$inferSelect["eventSuggestion"] = null;
  try {
    const parsed = await parseNoteForCalendar(userId, body, title);
    if (parsed.startsAt && parsed.confidence >= 0.7) {
      suggestion = {
        title: parsed.title,
        startsAt: parsed.startsAt,
        endsAt: parsed.endsAt,
        location: parsed.location,
        audience: parsed.audience,
        durationMinutes: parsed.durationMinutes,
        confidence: parsed.confidence,
      };
    }
  } catch (err) {
    logger.warn({ err, noteId }, "refreshNoteEventSuggestion parser failed");
    return null;
  }
  const [updated] = await db
    .update(notesTable)
    .set({ eventSuggestion: suggestion, updatedAt: new Date() })
    .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId), isNull(notesTable.deletedAt)))
    .returning();
  return updated ?? null;
}

export interface ListNotesFilter {
  category?: string;
  type?: string;
  tag?: string;
  linkedObjectType?: string;
}

export interface CreateNoteData {
  title?: string;
  body: string;
  type?: string;
  tags?: string[];
  category?: string;
  pinned?: boolean;
  linkedObjectType?: string;
  linkedObjectId?: string;
  source?: Source;
}

export interface UpdateNoteData {
  title?: string | null;
  body?: string;
  tags?: string[] | null;
  category?: string | null;
  pinned?: boolean;
  linkedObjectType?: string | null;
  linkedObjectId?: string | null;
}

export async function listNotes(userId: string, filter: ListNotesFilter = {}) {
  const conditions = [
    eq(notesTable.userId, userId),
    isNull(notesTable.deletedAt),
  ];

  if (filter.category) conditions.push(eq(notesTable.category, filter.category));
  if (filter.type) conditions.push(eq(notesTable.type, filter.type));
  if (filter.linkedObjectType) conditions.push(eq(notesTable.linkedObjectType, filter.linkedObjectType));

  const rows = await db
    .select()
    .from(notesTable)
    .where(and(...conditions))
    .orderBy(desc(notesTable.updatedAt));

  if (filter.tag) {
    return rows.filter((n) => Array.isArray(n.tags) && n.tags.includes(filter.tag!));
  }

  return rows;
}

export async function createNote(userId: string, data: CreateNoteData) {
  const [note] = await db
    .insert(notesTable)
    .values({
      userId,
      title: data.title ?? null,
      body: data.body,
      type: data.type ?? "text",
      tags: data.tags ?? null,
      category: data.category ?? null,
      pinned: data.pinned ? "true" : "false",
      linkedObjectType: data.linkedObjectType ?? null,
      linkedObjectId: data.linkedObjectId ?? null,
      source: data.source ?? "web",
    })
    .returning();
  return note;
}

export async function getNote(userId: string, noteId: string) {
  const [note] = await db
    .select()
    .from(notesTable)
    .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId), isNull(notesTable.deletedAt)));
  return note ?? null;
}

export async function updateNote(userId: string, noteId: string, data: UpdateNoteData) {
  const updateData: Partial<typeof notesTable.$inferInsert> = { updatedAt: new Date() };

  if (data.title !== undefined) updateData.title = data.title ?? null;
  if (data.body !== undefined) updateData.body = data.body;
  if ("tags" in data) updateData.tags = data.tags ?? null;
  if ("category" in data) updateData.category = data.category ?? null;
  if (data.pinned !== undefined) updateData.pinned = data.pinned ? "true" : "false";
  if ("linkedObjectType" in data) updateData.linkedObjectType = data.linkedObjectType ?? null;
  if ("linkedObjectId" in data) updateData.linkedObjectId = data.linkedObjectId ?? null;

  const [updated] = await db
    .update(notesTable)
    .set(updateData)
    .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId), isNull(notesTable.deletedAt)))
    .returning();
  return updated ?? null;
}

export async function deleteNote(userId: string, noteId: string) {
  const [deleted] = await db
    .update(notesTable)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(notesTable.id, noteId), eq(notesTable.userId, userId), isNull(notesTable.deletedAt)))
    .returning();
  return deleted ?? null;
}

export async function convertNoteToTask(userId: string, noteId: string) {
  const note = await getNote(userId, noteId);
  if (!note) return null;

  const [task] = await db
    .insert(tasksTable)
    .values({
      userId,
      title: note.title ?? note.body.slice(0, 100),
      description: note.body,
      linkedObjectType: "note",
      linkedObjectId: note.id,
      source: "web",
    })
    .returning();

  await db
    .update(notesTable)
    .set({ convertedToTaskId: task.id, updatedAt: new Date() })
    .where(eq(notesTable.id, noteId));

  return { note, task };
}

export async function createVoiceTranscriptNote(userId: string, data: { title?: string; body: string; tags?: string[] }) {
  return createNote(userId, {
    ...data,
    type: "voice_transcript",
    category: "voice",
    source: "mobile",
  });
}
