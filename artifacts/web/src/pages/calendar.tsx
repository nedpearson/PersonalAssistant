import { useState, useCallback } from "react";
import { format, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, isSameMonth, isToday, isSameDay, addMonths, subMonths } from "date-fns";
import {
  useSyncCalendar,
  useListCalendarEvents,
  useListCalendars,
  useGetCalendarEvent,
  getListCalendarEventsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { CalendarEventItem } from "@workspace/api-client-react";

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
    </button>
  );
}

function EventDetailPanel({ event, onClose }: { event: CalendarEventItem; onClose: () => void }) {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const detailQ = useGetCalendarEvent(event.id);
  const detail = detailQ.data?.event;
  const nav = detailQ.data?.navigation;
  const attendees = detail?.attendees ?? [];
  const familyMember = detail?.familyMember ?? null;

  return (
    <div className="fixed inset-y-0 right-0 z-30 w-80 border-l border-zinc-200 bg-white shadow-xl flex flex-col">
      <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
        <span className="text-sm font-semibold text-zinc-800">Event details</span>
        <button onClick={onClose} className="text-zinc-400 hover:text-zinc-700 text-lg leading-none">&times;</button>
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
            onClick={handleSync}
            disabled={syncMutation.isPending}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {syncMutation.isPending ? "Syncing…" : "↻ Sync Google Calendar"}
          </button>
        </div>
      </div>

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
