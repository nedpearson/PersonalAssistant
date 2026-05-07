import { useState, useCallback, useEffect } from "react";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, isSameMonth, isToday, isSameDay, addMonths, subMonths } from "date-fns";
import {
  useSyncCalendar,
  useListCalendarEvents,
  useListCalendars,
  useListFamilyMembers,
  useGetCalendarEvent,
  useCreateCalendarEvent,
  useUpdateCalendarEvent,
  getListCalendarEventsQueryKey,
  getGetCalendarEventQueryKey,
  getGetFamilyScheduleQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { CalendarEventItem } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

function EventDot({ color }: { color?: string | null }) {
  return (
    <span
      className="inline-block h-1.5 w-1.5 rounded-full"
      style={{ backgroundColor: color ?? "#6366f1" }}
    />
  );
}

function EventPill({ event, onClick }: { event: CalendarEventItem; onClick: () => void }) {
  const time = event.allDay
    ? "All day"
    : format(new Date(event.startsAt), "h:mm a");
  return (
    <button
      onClick={onClick}
      className="w-full truncate rounded px-1.5 py-0.5 text-left text-xs hover:opacity-80"
      style={{ backgroundColor: (event.calendarColor ?? "#6366f1") + "22", color: event.calendarColor ?? "#6366f1" }}
    >
      <span className="font-medium">{time}</span> {event.title}
      {event.familyMember && (
        <span className="ml-1 rounded bg-indigo-100 px-1 py-[1px] text-[9px] font-semibold uppercase text-indigo-700">
          {event.familyMember.name}
        </span>
      )}
    </button>
  );
}

interface CreateEventFormState {
  title: string;
  startsAt: string;
  durationMinutes: number;
  location: string;
  description: string;
  calendarId: string;
  familyMemberIds: string[];
}

function pad(n: number) {
  return String(n).padStart(2, "0");
}

function dateToLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function defaultStartsAt(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() + 60 - (d.getMinutes() % 15));
  d.setSeconds(0, 0);
  return dateToLocalInput(d);
}

const EMPTY_EVENT_FORM: CreateEventFormState = {
  title: "",
  startsAt: defaultStartsAt(),
  durationMinutes: 60,
  location: "",
  description: "",
  calendarId: "",
  familyMemberIds: [],
};

interface EditingEvent {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  description: string | null;
  calendarId: string;
  familyMemberId: string | null;
}

function EventFormModal({
  open,
  editing,
  onClose,
  onSaved,
}: {
  open: boolean;
  editing: EditingEvent | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { toast } = useToast();
  const calendarsQ = useListCalendars();
  const familyQ = useListFamilyMembers();
  const calendars = calendarsQ.data?.calendars ?? [];
  const family = familyQ.data?.members ?? [];
  const isEdit = !!editing;
  const [form, setForm] = useState<CreateEventFormState>(EMPTY_EVENT_FORM);
  const [pendingConfirm, setPendingConfirm] = useState<string | null>(null);
  const qc = useQueryClient();

  // Hydrate form when opening for a specific event (or reset for create).
  useEffect(() => {
    if (!open) return;
    setPendingConfirm(null);
    if (editing) {
      const start = new Date(editing.startsAt);
      const end = new Date(editing.endsAt);
      const dur = Math.max(5, Math.round((end.getTime() - start.getTime()) / 60000) || 60);
      setForm({
        title: editing.title,
        startsAt: dateToLocalInput(start),
        durationMinutes: dur,
        location: editing.location ?? "",
        description: editing.description ?? "",
        calendarId: editing.calendarId,
        familyMemberIds: editing.familyMemberId ? [editing.familyMemberId] : [],
      });
    } else {
      setForm(EMPTY_EVENT_FORM);
    }
  }, [open, editing]);

  function close() {
    setForm(EMPTY_EVENT_FORM);
    setPendingConfirm(null);
    onClose();
  }

  const create = useCreateCalendarEvent({
    mutation: {
      onSuccess: (res) => {
        if (res.event) {
          toast({ title: "Event created", description: res.event.title ?? undefined });
          onSaved();
          close();
        } else {
          toast({
            title: "More info needed",
            description: res.spokenReply ?? "The agent needs more info to schedule this.",
            variant: "destructive",
          });
        }
      },
      onError: () => toast({ title: "Failed", description: "Could not create event", variant: "destructive" }),
    },
  });

  const update = useUpdateCalendarEvent({
    mutation: {
      onSuccess: (res, vars) => {
        if (res.status === "needs_confirmation") {
          setPendingConfirm(
            res.spokenReply ?? "This event has attendees. Confirm rescheduling?",
          );
          return;
        }
        if (res.event) {
          toast({ title: "Event updated", description: res.event.title ?? undefined });
          if (vars?.id) {
            qc.invalidateQueries({ queryKey: getGetCalendarEventQueryKey(vars.id) });
          }
          onSaved();
          close();
        }
      },
      onError: () => toast({ title: "Failed", description: "Could not update event", variant: "destructive" }),
    },
  });

  if (!open) return null;

  function toggleFamily(id: string) {
    setForm((f) => ({
      ...f,
      familyMemberIds: f.familyMemberIds.includes(id)
        ? f.familyMemberIds.filter((x) => x !== id)
        : [...f.familyMemberIds, id],
    }));
  }

  function submit(confirmed = false) {
    const title = form.title.trim();
    if (!title) return;
    const startsAt = new Date(form.startsAt);
    if (Number.isNaN(startsAt.getTime())) {
      toast({ title: "Invalid date", variant: "destructive" });
      return;
    }
    if (isEdit && editing) {
      update.mutate({
        id: editing.id,
        data: {
          title,
          startsAt: startsAt.toISOString(),
          durationMinutes: form.durationMinutes,
          calendarId: form.calendarId || undefined,
          location: form.location.trim(),
          description: form.description.trim(),
          familyMemberIds: form.familyMemberIds,
          confirmed: confirmed || undefined,
        },
      });
      return;
    }
    create.mutate({
      data: {
        title,
        startsAt: startsAt.toISOString(),
        durationMinutes: form.durationMinutes,
        calendarId: form.calendarId || undefined,
        location: form.location.trim() || undefined,
        description: form.description.trim() || undefined,
        familyMemberIds: form.familyMemberIds.length ? form.familyMemberIds : undefined,
        audience: form.familyMemberIds.length ? "family" : undefined,
      },
    });
  }
  const pending = create.isPending || update.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <form
        onSubmit={(e) => { e.preventDefault(); submit(false); }}
        className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl"
      >
        <h3 className="mb-4 text-base font-semibold text-zinc-900">
          {isEdit ? "Edit event" : "New event"}
        </h3>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Title *</label>
            <input
              autoFocus
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-zinc-600">Start</label>
              <input
                type="datetime-local"
                required
                value={form.startsAt}
                onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div className="w-28">
              <label className="mb-1 block text-xs font-medium text-zinc-600">Duration (min)</label>
              <input
                type="number"
                min={5}
                max={1440}
                step={5}
                value={form.durationMinutes}
                onChange={(e) => setForm((f) => ({ ...f, durationMinutes: Number(e.target.value) || 60 }))}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Calendar</label>
            <select
              value={form.calendarId}
              onChange={(e) => setForm((f) => ({ ...f, calendarId: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="">Default</option>
              {calendars.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.kind === "family" ? " (family)" : ""}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Location</label>
            <input
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Family members</label>
            {family.length === 0 ? (
              <p className="text-xs text-zinc-500">Add family members on the Family page first.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {family.map((m) => {
                  const active = form.familyMemberIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleFamily(m.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-indigo-600 bg-indigo-600 text-white"
                          : "border-zinc-300 bg-white text-zinc-700 hover:border-indigo-300"
                      }`}
                    >
                      {m.name}
                      {m.email ? "" : " (no email)"}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="mt-1 text-[11px] text-zinc-400">
              First selected becomes the primary tag. Members with email are also invited.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-zinc-600">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
        {pendingConfirm && (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-medium">Confirm reschedule</p>
            <p className="mt-1">{pendingConfirm}</p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="rounded px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
              >
                Back
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => submit(true)}
                className="rounded bg-amber-600 px-3 py-1 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {pending ? "Saving…" : "Yes, reschedule"}
              </button>
            </div>
          </div>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={close}
            className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {pending ? "Saving…" : isEdit ? "Save changes" : "Create event"}
          </button>
        </div>
      </form>
    </div>
  );
}

function EventDetailPanel({
  event,
  onClose,
  onEdit,
}: {
  event: CalendarEventItem;
  onClose: () => void;
  onEdit: (e: EditingEvent) => void;
}) {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const detailQ = useGetCalendarEvent(event.id);
  const detail = detailQ.data?.event;
  const nav = detailQ.data?.navigation;
  const attendees = detail?.attendees ?? [];
  const familyMember = detail?.familyMember ?? null;

  function handleEdit() {
    const source = detail ?? event;
    onEdit({
      id: source.id,
      title: source.title,
      startsAt: source.startsAt,
      endsAt: source.endsAt,
      location: source.location ?? null,
      description: source.description ?? detail?.description ?? null,
      calendarId: source.calendarId,
      familyMemberId: source.familyMember?.id ?? source.familyMemberId ?? null,
    });
  }

  return (
    <div className="fixed inset-y-0 right-0 z-30 w-80 border-l border-zinc-200 bg-white shadow-xl flex flex-col">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <span className="text-sm font-semibold text-zinc-800">Event details</span>
        <div className="flex items-center gap-2">
          <button
            onClick={handleEdit}
            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
          >
            Edit
          </button>
          <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700 text-lg leading-none">&times;</button>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <EventDot color={event.calendarColor} />
            <span className="text-xs text-zinc-400">{event.calendarName}</span>
            {event.calendarKind === "family" && (
              <span className="text-[10px] uppercase tracking-wide font-semibold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded">
                Family
              </span>
            )}
            {familyMember && (
              <span className="text-[10px] uppercase tracking-wide font-semibold text-indigo-700 bg-indigo-100 px-1.5 py-0.5 rounded">
                {familyMember.name}
              </span>
            )}
          </div>
          <h2 className="text-lg font-semibold text-zinc-900">{event.title}</h2>
        </div>
        <div className="text-sm text-zinc-600">
          {event.allDay ? (
            <p>{format(start, "EEEE, MMMM d, yyyy")} · All day</p>
          ) : (
            <>
              <p>{format(start, "EEEE, MMMM d, yyyy")}</p>
              <p className="text-zinc-500">{format(start, "h:mm a")} – {format(end, "h:mm a")}</p>
            </>
          )}
        </div>
        {event.location && (
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wide mb-1">Location</p>
            <p className="text-sm text-zinc-700">{event.location}</p>
            {(nav?.waze || nav?.googleMaps) && (
              <div className="mt-2 flex gap-2">
                {nav.waze && (
                  <a
                    href={nav.waze}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium px-3 py-1.5 rounded bg-sky-600 text-white hover:bg-sky-700"
                  >
                    Open in Waze
                  </a>
                )}
                {nav.googleMaps && (
                  <a
                    href={nav.googleMaps}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-medium px-3 py-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Google Maps
                  </a>
                )}
              </div>
            )}
          </div>
        )}
        {attendees.length > 0 && (
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wide mb-1">
              Attendees ({attendees.length})
            </p>
            <ul className="space-y-1">
              {attendees.map((a) => (
                <li key={a.id} className="text-sm text-zinc-700 flex items-center justify-between">
                  <span>
                    {a.displayName ?? a.email}
                    {a.isOrganizer && (
                      <span className="ml-1 text-[10px] uppercase text-zinc-400">organizer</span>
                    )}
                  </span>
                  <span className="text-[10px] uppercase text-zinc-400">{a.response}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {event.description && (
          <div>
            <p className="text-xs font-medium text-zinc-400 uppercase tracking-wide mb-1">Description</p>
            <p className="text-sm text-zinc-700 whitespace-pre-wrap">{event.description}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function CalendarPage() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedEvent, setSelectedEvent] = useState<CalendarEventItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EditingEvent | null>(null);

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart);
  const calEnd = endOfWeek(monthEnd);

  const { data: eventsData, isLoading: eventsLoading } = useListCalendarEvents({
    from: calStart.toISOString(),
    to: calEnd.toISOString(),
  });
  const { data: calendarsData } = useListCalendars();
  const syncMutation = useSyncCalendar();
  const qc = useQueryClient();

  const events = eventsData?.events ?? [];
  const calendars = calendarsData?.calendars ?? [];

  const handleSync = useCallback(async () => {
    await syncMutation.mutateAsync(undefined as unknown as void);
    await qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
  }, [syncMutation, qc]);

  // Build calendar grid
  const weeks: Date[][] = [];
  let day = calStart;
  while (day <= calEnd) {
    const week: Date[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }

  const eventsOnDay = (d: Date) =>
    events.filter((e) => isSameDay(new Date(e.startsAt), d));

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ‹
          </button>
          <h1 className="text-lg font-semibold text-zinc-900">
            {format(currentMonth, "MMMM yyyy")}
          </h1>
          <button
            onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            ›
          </button>
          <button
            onClick={() => setCurrentMonth(new Date())}
            className="rounded-lg border border-zinc-200 px-3 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
          >
            Today
          </button>
        </div>
        <div className="flex items-center gap-3">
          {eventsLoading && (
            <span className="text-xs text-zinc-400">Loading…</span>
          )}
          <button
            onClick={() => { setEditing(null); setFormOpen(true); }}
            className="flex items-center gap-1.5 rounded-lg border border-indigo-600 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
          >
            + New event
          </button>
          <button
            onClick={handleSync}
            disabled={syncMutation.isPending}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {syncMutation.isPending ? "Syncing…" : "↻ Sync Google Calendar"}
          </button>
        </div>
      </div>

      <EventFormModal
        open={formOpen}
        editing={editing}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetFamilyScheduleQueryKey() });
        }}
      />

      <div className="flex flex-1 overflow-hidden">
        {/* Calendar grid */}
        <div className={`flex flex-1 flex-col overflow-auto ${selectedEvent ? "mr-80" : ""}`}>
          {/* Day headers */}
          <div className="grid grid-cols-7 border-b border-zinc-100 bg-zinc-50">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-2 text-center text-xs font-medium text-zinc-400">
                {d}
              </div>
            ))}
          </div>

          {/* Weeks */}
          <div className="flex-1">
            {weeks.map((week, wi) => (
              <div key={wi} className="grid grid-cols-7 border-b border-zinc-100" style={{ minHeight: "100px" }}>
                {week.map((d, di) => {
                  const dayEvents = eventsOnDay(d);
                  const inMonth = isSameMonth(d, currentMonth);
                  const today = isToday(d);
                  return (
                    <div
                      key={di}
                      className={`border-r border-zinc-100 p-1 ${!inMonth ? "bg-zinc-50" : "bg-white"}`}
                    >
                      <div className="mb-1 flex items-center justify-center">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                            today
                              ? "bg-indigo-600 text-white"
                              : inMonth
                                ? "text-zinc-800"
                                : "text-zinc-300"
                          }`}
                        >
                          {format(d, "d")}
                        </span>
                      </div>
                      <div className="space-y-0.5">
                        {dayEvents.slice(0, 3).map((ev) => (
                          <EventPill
                            key={ev.id}
                            event={ev}
                            onClick={() => setSelectedEvent(ev)}
                          />
                        ))}
                        {dayEvents.length > 3 && (
                          <span className="block px-1.5 text-xs text-zinc-400">
                            +{dayEvents.length - 3} more
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* Event detail panel */}
        {selectedEvent && (
          <EventDetailPanel
            event={selectedEvent}
            onClose={() => setSelectedEvent(null)}
            onEdit={(e) => {
              setEditing(e);
              setFormOpen(true);
            }}
          />
        )}
      </div>

      {/* Calendar legend */}
      {calendars.length > 0 && (
        <div className="flex items-center gap-4 border-t border-zinc-100 bg-white px-6 py-2">
          {calendars.map((cal) => (
            <div key={cal.id} className="flex items-center gap-1.5">
              <EventDot color={cal.color} />
              <span className="text-xs text-zinc-500">{cal.name}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
