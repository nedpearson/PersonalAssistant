import { useState, useEffect } from "react";
import { format, parseISO } from "date-fns";
import {
  useListNotes,
  useCreateNote,
  useUpdateNote,
  useDeleteNote,
  useConvertNoteToTask,
  useConvertNoteToEvent,
  useConvertNoteToGrocery,
  getListNotesQueryKey,
  getListTasksQueryKey,
  getListCalendarEventsQueryKey,
} from "@workspace/api-client-react";
import type { NoteItem, ConvertNoteToEventResponse } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  FileText, Plus, Edit3, Trash2, Loader2, X, Mic, Sparkles, Globe, Pin,
  CheckSquare2, Calendar, CalendarPlus, ShoppingCart, Tag, ChevronRight, Search,
} from "lucide-react";
import { DetailDrawer } from "@/components/DetailDrawer";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

// ─── Constants ────────────────────────────────────────────────────────────────
const CATEGORIES = [
  { id: "", label: "All Notes", icon: FileText, color: "text-zinc-500" },
  { id: "manual", label: "Manual", icon: Edit3, color: "text-zinc-600" },
  { id: "voice", label: "Voice", icon: Mic, color: "text-violet-600" },
  { id: "ai_summary", label: "AI Summary", icon: Sparkles, color: "text-indigo-600" },
  { id: "email_digest", label: "Email Digest", icon: FileText, color: "text-blue-600" },
] as const;

const TYPE_ICONS: Record<string, React.ReactNode> = {
  text: <Edit3 className="h-3 w-3" />,
  voice_transcript: <Mic className="h-3 w-3" />,
};

const SOURCE_LABELS: Record<string, string> = {
  web: "Web", mobile: "Mobile", ai: "AI", voice: "Voice",
  email: "Email", system: "System", google: "Google",
};

// ─── Note form ────────────────────────────────────────────────────────────────
interface NoteFormState {
  title: string;
  body: string;
  category: string;
  tags: string;
  pinned: boolean;
  type: "text" | "voice_transcript";
}

const DEFAULT_FORM: NoteFormState = {
  title: "",
  body: "",
  category: "manual",
  tags: "",
  pinned: false,
  type: "text",
};

function noteToForm(n: NoteItem): NoteFormState {
  return {
    title: n.title ?? "",
    body: n.body,
    category: n.category ?? "manual",
    tags: (n.tags ?? []).join(", "),
    pinned: n.pinned === "true",
    type: (n.type as "text" | "voice_transcript") ?? "text",
  };
}

function parseTags(raw: string): string[] {
  return raw.split(",").map((t) => t.trim()).filter(Boolean);
}

// ─── NoteCard ─────────────────────────────────────────────────────────────────
function NoteCard({
  note,
  onSelect,
  onAddToCalendar,
  addingToCalendar,
}: {
  note: NoteItem;
  onSelect: (n: NoteItem) => void;
  onAddToCalendar: (n: NoteItem) => void;
  addingToCalendar: boolean;
}) {
  const snippet = note.body.slice(0, 120);
  const suggestion = note.eventSuggestion;
  const showSuggestion =
    !!suggestion &&
    !!suggestion.startsAt &&
    suggestion.confidence >= 0.7 &&
    !note.convertedToTaskId;
  const suggestedWhen = suggestion?.startsAt
    ? new Date(suggestion.startsAt).toLocaleString(undefined, {
        weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
      })
    : null;
  return (
    <div
      className="group flex w-full cursor-pointer flex-col gap-1.5 rounded-lg border border-zinc-200 bg-white p-4 text-left hover:border-zinc-300 hover:shadow-sm transition-all"
      onClick={() => onSelect(note)}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-zinc-800 line-clamp-1">
          {note.title || snippet.slice(0, 40) || "(no content)"}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          {note.pinned === "true" && <Pin className="h-3 w-3 text-amber-500" />}
          {note.type === "voice_transcript" && <Mic className="h-3 w-3 text-violet-500" />}
          {note.convertedToTaskId && (
            <span className="text-[9px] bg-green-50 text-green-700 px-1 rounded">→ Task</span>
          )}
        </div>
      </div>

      {note.title && (
        <p className="text-xs text-zinc-500 line-clamp-2">{snippet}</p>
      )}

      <div className="flex flex-wrap items-center gap-1.5 mt-1">
        {note.category && (
          <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">{note.category}</span>
        )}
        {(note.tags ?? []).slice(0, 3).map((tag) => (
          <span key={tag} className="inline-flex items-center gap-0.5 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-600">
            <Tag className="h-2 w-2" />{tag}
          </span>
        ))}
        <span className="ml-auto text-[10px] text-zinc-300">
          {format(parseISO(note.updatedAt), "MMM d")}
        </span>
      </div>

      {showSuggestion && (
        <button
          type="button"
          disabled={addingToCalendar}
          className="mt-2 flex w-full items-center gap-2 rounded-md border border-blue-100 bg-blue-50 px-2.5 py-1.5 text-left text-[11px] text-blue-700 hover:bg-blue-100 transition-colors disabled:opacity-60"
          onClick={(e) => { e.stopPropagation(); onAddToCalendar(note); }}
          title={suggestedWhen ? `Adds to calendar at ${suggestedWhen}` : undefined}
        >
          {addingToCalendar ? (
            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
          ) : (
            <CalendarPlus className="h-3 w-3 shrink-0" />
          )}
          <span className="flex-1 leading-tight">
            <span className="font-medium">Looks like an appointment — add to calendar?</span>
            {suggestedWhen && (
              <span className="block text-[10px] text-blue-600/80">{suggestedWhen}</span>
            )}
          </span>
        </button>
      )}
    </div>
  );
}

// ─── Note form dialog ─────────────────────────────────────────────────────────
function NoteFormDialog({
  open,
  editingNote,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingNote: NoteItem | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [form, setForm] = useState<NoteFormState>(DEFAULT_FORM);

  useEffect(() => {
    setForm(editingNote ? noteToForm(editingNote) : DEFAULT_FORM);
  }, [editingNote, open]);

  const createNote = useCreateNote({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
        toast({ title: "Note created" });
        onSaved();
      },
      onError() {
        toast({ title: "Failed to create note", variant: "destructive" });
      },
    },
  });

  const updateNote = useUpdateNote({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
        toast({ title: "Note saved" });
        onSaved();
      },
      onError() {
        toast({ title: "Failed to save note", variant: "destructive" });
      },
    },
  });

  function handleSave() {
    if (!form.body.trim()) return;
    const tags = parseTags(form.tags);
    if (editingNote) {
      updateNote.mutate({
        id: editingNote.id,
        data: {
          title: form.title || null,
          body: form.body.trim(),
          tags: tags.length ? tags : null,
          category: form.category || null,
          pinned: form.pinned,
        },
      });
    } else {
      createNote.mutate({
        data: {
          title: form.title || undefined,
          body: form.body.trim(),
          type: form.type,
          tags: tags.length ? tags : undefined,
          category: form.category || undefined,
          pinned: form.pinned,
        },
      });
    }
  }

  const isSaving = createNote.isPending || updateNote.isPending;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{editingNote ? "Edit note" : "New note"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="note-title">Title (optional)</Label>
              <input
                id="note-title"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="Note title…"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note-category">Category</Label>
              <select
                id="note-category"
                className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              >
                {CATEGORIES.filter((c) => c.id).map((c) => (
                  <option key={c.id} value={c.id}>{c.label}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="note-body">Content *</Label>
            <textarea
              id="note-body"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none font-mono"
              rows={8}
              placeholder="Start writing…"
              value={form.body}
              autoFocus
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="note-tags">Tags (comma-separated)</Label>
            <input
              id="note-tags"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              placeholder="work, ideas, followup"
              value={form.tags}
              onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
            />
          </div>

          <div className="flex items-center gap-6">
            <label className="flex items-center gap-2 text-sm text-zinc-600 cursor-pointer">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                checked={form.pinned}
                onChange={(e) => setForm((f) => ({ ...f, pinned: e.target.checked }))}
              />
              <Pin className="h-3.5 w-3.5 text-amber-500" />
              Pin note
            </label>
            {!editingNote && (
              <label className="flex items-center gap-2 text-sm text-zinc-600 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
                  checked={form.type === "voice_transcript"}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.checked ? "voice_transcript" : "text" }))}
                />
                <Mic className="h-3.5 w-3.5 text-violet-500" />
                Voice transcript
              </label>
            )}
          </div>
        </div>

        <DialogFooter>
          <button
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 transition-colors"
            onClick={onClose}
            disabled={isSaving}
          >
            Cancel
          </button>
          <button
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
            onClick={handleSave}
            disabled={isSaving || !form.body.trim()}
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : editingNote ? "Save changes" : "Create note"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Note detail drawer ───────────────────────────────────────────────────────
function NoteDetailDrawer({
  note,
  onClose,
  onEdit,
  onDelete,
}: {
  note: NoteItem | null;
  onClose: () => void;
  onEdit: (n: NoteItem) => void;
  onDelete: (n: NoteItem) => void;
}) {
  const { toast } = useToast();
  const qc = useQueryClient();

  const convertToTask = useConvertNoteToTask({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() });
        toast({ title: "Task created from note!" });
      },
      onError() {
        toast({ title: "Failed to convert note to task", variant: "destructive" });
      },
    },
  });

  const [pickTimeFor, setPickTimeFor] = useState<{ noteId: string; suggestion: ConvertNoteToEventResponse } | null>(null);

  const convertToEvent = useConvertNoteToEvent({
    mutation: {
      onSuccess(data, variables) {
        if (data.status === "created" && data.event) {
          qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
          const when = new Date(data.event.startsAt).toLocaleString(undefined, {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
          });
          toast({ title: "Added to calendar", description: `${data.event.title} on ${when}` });
          return;
        }
        if (data.status === "no_calendar") {
          toast({
            title: "No calendar connected",
            description: data.spokenReply ?? "Connect a Google calendar in Settings before adding events from notes.",
            variant: "destructive",
          });
          return;
        }
        // needs_datetime — open the picker dialog
        setPickTimeFor({ noteId: variables.id, suggestion: data });
      },
      onError() {
        toast({ title: "Failed to create calendar event from note", variant: "destructive" });
      },
    },
  });

  const convertToGrocery = useConvertNoteToGrocery({
    mutation: {
      onSuccess(data) {
        const count = (data as { items?: unknown[] })?.items?.length ?? 0;
        toast({
          title: data.message ?? `Added ${count} item${count !== 1 ? "s" : ""} to your grocery list`,
          description: "View your grocery list to see them.",
        });
      },
      onError() {
        toast({ title: "Failed to convert note to grocery items", variant: "destructive" });
      },
    },
  });

  if (!note) return (
    <PickEventTimeDialog
      open={!!pickTimeFor}
      suggestion={pickTimeFor?.suggestion ?? null}
      isPending={convertToEvent.isPending}
      onCancel={() => setPickTimeFor(null)}
      onConfirm={(startsAt, overrides) => {
        if (!pickTimeFor) return;
        convertToEvent.mutate({
          id: pickTimeFor.noteId,
          data: {
            startsAt: startsAt.toISOString(),
            title: pickTimeFor.suggestion.suggestedTitle ?? null,
            location: overrides.location,
            audience: overrides.audience,
            durationMinutes: pickTimeFor.suggestion.suggestedDurationMinutes ?? null,
          },
        });
        setPickTimeFor(null);
      }}
    />
  );

  return (
    <>
    <DetailDrawer
      open={!!note}
      onClose={onClose}
      title={note.title ?? "Note"}
      subtitle={`${note.type === "voice_transcript" ? "Voice transcript" : "Text note"} · ${note.category ?? "—"}`}
    >
      <div className="flex flex-col">
        {/* Action bar */}
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-5 py-3">
          <button
            className="flex items-center gap-1.5 rounded-md bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200 transition-colors"
            onClick={() => onEdit(note)}
          >
            <Edit3 className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            className="flex items-center gap-1.5 rounded-md bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 transition-colors ml-auto"
            onClick={() => onDelete(note)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>

        {/* Convert actions */}
        <div className="border-b border-zinc-100 px-5 py-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Convert to…</p>
          <div className="flex flex-wrap gap-2">
            <button
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                note.convertedToTaskId
                  ? "bg-green-50 text-green-600 cursor-default"
                  : "bg-amber-50 text-amber-700 hover:bg-amber-100",
              )}
              disabled={convertToTask.isPending || !!note.convertedToTaskId}
              onClick={() => convertToTask.mutate({ id: note.id })}
            >
              {convertToTask.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckSquare2 className="h-3.5 w-3.5" />}
              {note.convertedToTaskId ? "Already a task" : "Task"}
            </button>
            <button
              className="flex items-center gap-1.5 rounded-md bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-100 transition-colors"
              disabled={convertToEvent.isPending}
              onClick={() => convertToEvent.mutate({ id: note.id, data: {} })}
            >
              {convertToEvent.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calendar className="h-3.5 w-3.5" />}
              Calendar event
            </button>
            <button
              className="flex items-center gap-1.5 rounded-md bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-100 transition-colors"
              disabled={convertToGrocery.isPending}
              onClick={() => convertToGrocery.mutate({ id: note.id })}
            >
              {convertToGrocery.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShoppingCart className="h-3.5 w-3.5" />}
              Grocery item
            </button>
          </div>
        </div>

        {/* Meta */}
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-100 px-5 py-3">
          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px]",
            note.type === "voice_transcript" ? "bg-violet-50 text-violet-600" : "bg-zinc-50 text-zinc-500")}>
            {TYPE_ICONS[note.type] ?? <Edit3 className="h-3 w-3" />}
            {note.type === "voice_transcript" ? "Voice transcript" : "Text"}
          </span>
          {note.pinned === "true" && (
            <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-600">
              <Pin className="h-3 w-3" /> Pinned
            </span>
          )}
          {note.category && (
            <span className="inline-flex items-center rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">
              {note.category}
            </span>
          )}
          <span className="inline-flex items-center gap-1 rounded bg-zinc-50 px-1.5 py-0.5 text-[10px] text-zinc-400">
            <Globe className="h-3 w-3" />
            {SOURCE_LABELS[note.source] ?? note.source}
          </span>
        </div>

        {/* Tags */}
        {(note.tags ?? []).length > 0 && (
          <div className="border-b border-zinc-100 px-5 py-3">
            <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Tags</p>
            <div className="flex flex-wrap gap-1.5">
              {(note.tags ?? []).map((tag) => (
                <span key={tag} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs text-indigo-600">
                  <Tag className="h-2.5 w-2.5" />{tag}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 px-5 py-4 border-b border-zinc-100">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Content</p>
          <div className="rounded-lg bg-zinc-50 p-3">
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-700">{note.body}</p>
          </div>
        </div>

        {/* Linked object */}
        {note.linkedObjectType && (
          <div className="border-b border-zinc-100 px-5 py-3">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Linked to</p>
            <div className="flex items-center gap-1.5 text-sm text-indigo-600">
              <ChevronRight className="h-3.5 w-3.5" />
              {note.linkedObjectType}
              {note.linkedObjectId && (
                <span className="text-xs text-zinc-400">{note.linkedObjectId.slice(0, 8)}…</span>
              )}
            </div>
          </div>
        )}

        {/* Converted task reference */}
        {note.convertedToTaskId && (
          <div className="border-b border-zinc-100 px-5 py-3">
            <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Converted to task</p>
            <div className="flex items-center gap-1.5 text-sm text-green-600">
              <CheckSquare2 className="h-3.5 w-3.5" />
              Task created · {note.convertedToTaskId.slice(0, 8)}…
            </div>
          </div>
        )}

        {/* History */}
        <div className="px-5 py-3 space-y-1">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">History</p>
          <p className="text-xs text-zinc-400">Created {format(parseISO(note.createdAt), "MMM d, yyyy 'at' h:mm a")}</p>
          <p className="text-xs text-zinc-400">Updated {format(parseISO(note.updatedAt), "MMM d, yyyy 'at' h:mm a")}</p>
        </div>
      </div>
    </DetailDrawer>
    <PickEventTimeDialog
      open={!!pickTimeFor}
      suggestion={pickTimeFor?.suggestion ?? null}
      isPending={convertToEvent.isPending}
      onCancel={() => setPickTimeFor(null)}
      onConfirm={(startsAt, overrides) => {
        if (!pickTimeFor) return;
        convertToEvent.mutate({
          id: pickTimeFor.noteId,
          data: {
            startsAt: startsAt.toISOString(),
            title: pickTimeFor.suggestion.suggestedTitle ?? null,
            location: overrides.location,
            audience: overrides.audience,
            durationMinutes: pickTimeFor.suggestion.suggestedDurationMinutes ?? null,
          },
        });
        setPickTimeFor(null);
      }}
    />
    </>
  );
}

function PickEventTimeDialog({
  open, suggestion, onCancel, onConfirm, isPending,
}: {
  open: boolean;
  suggestion: ConvertNoteToEventResponse | null;
  onCancel: () => void;
  onConfirm: (startsAt: Date, overrides: { location: string | null; audience: "personal" | "family" | null }) => void;
  isPending: boolean;
}) {
  const [customValue, setCustomValue] = useState("");
  const [locationValue, setLocationValue] = useState("");
  const [audienceValue, setAudienceValue] = useState<"personal" | "family" | null>(null);
  useEffect(() => {
    if (!open) { setCustomValue(""); setLocationValue(""); setAudienceValue(null); return; }
    const seed = suggestion?.suggestedStartsAt
      ? new Date(suggestion.suggestedStartsAt)
      : nextHourMark();
    setCustomValue(toLocalInputValue(seed));
    setLocationValue(suggestion?.suggestedLocation ?? "");
    setAudienceValue(suggestion?.suggestedAudience ?? null);
  }, [open, suggestion]);

  const overrides = () => ({
    location: locationValue.trim() ? locationValue.trim() : null,
    audience: audienceValue,
  });

  const presets = buildEventTimePresets();
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Pick a time</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <p className="text-sm text-zinc-600">
            {suggestion?.spokenReply ?? "When should this be on your calendar?"}
          </p>
          {suggestion?.suggestedTitle && (
            <p className="text-sm font-medium text-zinc-900">{suggestion.suggestedTitle}</p>
          )}

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Quick picks
            </p>
            <div className="grid grid-cols-2 gap-2">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  disabled={isPending}
                  className="flex flex-col items-start rounded-md border border-zinc-200 bg-white px-3 py-2 text-left hover:bg-zinc-50 transition-colors disabled:opacity-60"
                  onClick={() => onConfirm(p.date, overrides())}
                >
                  <span className="text-sm font-medium text-zinc-900">{p.label}</span>
                  <span className="text-[11px] text-zinc-500">
                    {p.date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="note-event-custom">Or pick a specific time</Label>
            <input
              id="note-event-custom"
              type="datetime-local"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={customValue}
              onChange={(e) => setCustomValue(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="note-event-location">
              Location {suggestion?.suggestedLocation && <span className="text-[10px] font-normal text-indigo-600">· suggested</span>}
            </Label>
            <input
              id="note-event-location"
              type="text"
              placeholder="Add a location (optional)"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              value={locationValue}
              onChange={(e) => setLocationValue(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label>
              Who's coming {suggestion?.suggestedAudience && <span className="text-[10px] font-normal text-indigo-600">· suggested {suggestion.suggestedAudience}</span>}
            </Label>
            <div className="flex gap-2">
              {(["personal", "family"] as const).map((opt) => {
                const active = audienceValue === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setAudienceValue(active ? null : opt)}
                    className={cn(
                      "rounded-md border px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                      active
                        ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50",
                    )}
                  >
                    {opt}
                  </button>
                );
              })}
              {audienceValue && (
                <button
                  type="button"
                  onClick={() => setAudienceValue(null)}
                  className="rounded-md px-3 py-1.5 text-xs text-zinc-500 hover:bg-zinc-100"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <button
            className="rounded-md px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 transition-colors"
            onClick={onCancel}
            disabled={isPending}
          >
            Cancel
          </button>
          <button
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors disabled:opacity-50"
            disabled={isPending || !customValue}
            onClick={() => {
              const d = new Date(customValue);
              if (Number.isNaN(d.getTime())) return;
              onConfirm(d, overrides());
            }}
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add to calendar"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function nextHourMark(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

function toLocalInputValue(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildEventTimePresets(): Array<{ label: string; date: Date }> {
  const now = new Date();
  function at(daysFromNow: number, hour: number, minute = 0): Date {
    const d = new Date(now);
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(hour, minute, 0, 0);
    return d;
  }
  const sat = (6 - now.getDay() + 7) % 7 || 7;
  const mon = ((1 - now.getDay() + 7) % 7) || 7;
  return [
    { label: "In 1 hour", date: new Date(now.getTime() + 60 * 60 * 1000) },
    { label: "Tonight 7 PM", date: at(0, 19) },
    { label: "Tomorrow 9 AM", date: at(1, 9) },
    { label: "Tomorrow 6 PM", date: at(1, 18) },
    { label: "Saturday 10 AM", date: at(sat, 10) },
    { label: "Monday 9 AM", date: at(mon, 9) },
  ];
}

// ─── Main page ────────────────────────────────────────────────────────────────
export default function NotesPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [activeCategory, setActiveCategory] = useState<string>("");
  const [activeTag, setActiveTag] = useState<string>("");
  const [search, setSearch] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [selectedNote, setSelectedNote] = useState<NoteItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);

  const { data, isLoading, isError } = useListNotes({
    category: activeCategory || undefined,
    tag: activeTag || undefined,
  });

  const deleteNote = useDeleteNote({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
        toast({ title: "Note deleted" });
        setDeleteTarget(null);
        if (selectedNote?.id === deleteTarget?.id) setSelectedNote(null);
      },
      onError() {
        toast({ title: "Failed to delete note", variant: "destructive" });
      },
    },
  });

  const [addingSuggestionFor, setAddingSuggestionFor] = useState<string | null>(null);
  const addSuggestionToCalendar = useConvertNoteToEvent({
    mutation: {
      onSuccess(res) {
        setAddingSuggestionFor(null);
        if (res.status === "created" && res.event) {
          qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
          qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
          const when = new Date(res.event.startsAt).toLocaleString(undefined, {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
          });
          toast({ title: "Added to calendar", description: `${res.event.title} on ${when}` });
        } else if (res.status === "no_calendar") {
          toast({
            title: "No calendar connected",
            description: res.spokenReply ?? "Connect a Google calendar in Settings before adding events from notes.",
            variant: "destructive",
          });
        } else {
          toast({
            title: "Couldn't add to calendar",
            description: res.spokenReply ?? "Open the note and pick a time.",
            variant: "destructive",
          });
        }
      },
      onError() {
        setAddingSuggestionFor(null);
        toast({ title: "Failed to create calendar event from note", variant: "destructive" });
      },
    },
  });

  function handleAddSuggestionToCalendar(note: NoteItem) {
    const sug = note.eventSuggestion;
    if (!sug?.startsAt) return;
    setAddingSuggestionFor(note.id);
    addSuggestionToCalendar.mutate({
      id: note.id,
      data: {
        startsAt: sug.startsAt,
        endsAt: sug.endsAt ?? null,
        title: sug.title ?? null,
        location: sug.location ?? null,
        audience: sug.audience ?? null,
        durationMinutes: sug.durationMinutes ?? null,
      },
    });
  }

  const allNotes = data?.notes ?? [];
  const notes = search.trim()
    ? allNotes.filter((n) =>
        n.title?.toLowerCase().includes(search.toLowerCase()) ||
        n.body.toLowerCase().includes(search.toLowerCase())
      )
    : allNotes;

  const allTags = [...new Set(allNotes.flatMap((n) => n.tags ?? []))].sort();
  const catCfg = CATEGORIES.find((c) => c.id === activeCategory);

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100">
            <FileText className="h-5 w-5 text-zinc-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Notes</h1>
            <p className="text-xs text-zinc-500">
              {notes.length} {notes.length === 1 ? "note" : "notes"}
              {catCfg && catCfg.id ? ` · ${catCfg.label}` : ""}
              {activeTag ? ` · #${activeTag}` : ""}
            </p>
          </div>
        </div>
        <button
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 transition-colors"
          onClick={() => { setEditingNote(null); setFormOpen(true); }}
        >
          <Plus className="h-3.5 w-3.5" />
          New note
        </button>
      </div>

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="hidden w-44 shrink-0 border-r border-zinc-100 bg-white p-3 md:flex md:flex-col">
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Categories</p>
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.id}
                className={cn(
                  "flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm transition-colors",
                  activeCategory === c.id
                    ? "bg-zinc-100 font-medium text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-50",
                )}
                onClick={() => { setActiveCategory(c.id); setActiveTag(""); }}
              >
                <Icon className={cn("h-3.5 w-3.5", activeCategory === c.id ? c.color : "text-zinc-400")} />
                {c.label}
              </button>
            );
          })}

          {allTags.length > 0 && (
            <>
              <div className="my-2 h-px bg-zinc-100" />
              <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Tags</p>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  className={cn(
                    "flex w-full items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors",
                    activeTag === tag
                      ? "bg-indigo-50 font-medium text-indigo-700"
                      : "text-zinc-600 hover:bg-zinc-50",
                  )}
                  onClick={() => { setActiveTag(activeTag === tag ? "" : tag); setActiveCategory(""); }}
                >
                  <Tag className="h-3 w-3" />
                  #{tag}
                </button>
              ))}
            </>
          )}
        </aside>

        {/* Notes grid */}
        <main className="flex-1 overflow-y-auto p-4">
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2">
            <Search className="h-4 w-4 text-zinc-400 shrink-0" />
            <input
              className="flex-1 bg-transparent text-sm outline-none placeholder-zinc-400"
              placeholder="Search notes…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button onClick={() => setSearch("")} className="text-zinc-400 hover:text-zinc-600">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {isLoading && <LoadingState label="Loading notes…" />}
          {isError && <ErrorState message="Failed to load notes." />}
          {!isLoading && !isError && notes.length === 0 && (
            <EmptyState
              icon={<FileText className="h-8 w-8 text-zinc-300" />}
              title="No notes yet"
              description="Create a note to capture ideas, tasks, or anything else."
              action={
                <button
                  className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
                  onClick={() => { setEditingNote(null); setFormOpen(true); }}
                >
                  New note
                </button>
              }
            />
          )}
          {!isLoading && !isError && notes.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {notes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  onSelect={setSelectedNote}
                  onAddToCalendar={handleAddSuggestionToCalendar}
                  addingToCalendar={addingSuggestionFor === note.id}
                />
              ))}
            </div>
          )}
        </main>
      </div>

      {/* Dialogs */}
      <NoteFormDialog
        open={formOpen}
        editingNote={editingNote}
        onClose={() => { setFormOpen(false); setEditingNote(null); }}
        onSaved={() => { setFormOpen(false); setEditingNote(null); }}
      />

      <NoteDetailDrawer
        note={selectedNote}
        onClose={() => setSelectedNote(null)}
        onEdit={(n) => { setEditingNote(n); setFormOpen(true); setSelectedNote(null); }}
        onDelete={(n) => setDeleteTarget(n)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}
        title="Delete note"
        description={`"${deleteTarget?.title ?? "This note"}" will be permanently deleted.`}
        confirmLabel="Delete"
        destructive
        onConfirm={() => { if (deleteTarget) deleteNote.mutate({ id: deleteTarget.id }); }}
      />
    </div>
  );
}
