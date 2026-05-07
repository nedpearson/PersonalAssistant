import { useMemo, useState } from "react";
import {
  useGetTimeline,
  useGetTimelineConflicts,
  getGetTimelineQueryKey,
  getGetTimelineConflictsQueryKey,
} from "@workspace/api-client-react";
import { Calendar, AlertTriangle, Clock } from "lucide-react";

const KIND_COLOR: Record<string, string> = {
  event: "bg-indigo-100 text-indigo-700",
  task: "bg-amber-100 text-amber-700",
  reminder: "bg-emerald-100 text-emerald-700",
  alarm: "bg-rose-100 text-rose-700",
  timer: "bg-purple-100 text-purple-700",
  doordash_draft: "bg-orange-100 text-orange-700",
};

const SEVERITY_COLOR: Record<string, string> = {
  info: "bg-zinc-100 text-zinc-600",
  warning: "bg-amber-100 text-amber-700",
  alert: "bg-rose-100 text-rose-700",
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function TimelinePage() {
  const [hours, setHours] = useState(24);
  const range = useMemo(() => {
    const from = new Date().toISOString();
    const to = new Date(Date.now() + hours * 3600_000).toISOString();
    return { from, to };
  }, [hours]);

  const { data: timeline, isLoading } = useGetTimeline(range, {
    query: { refetchInterval: 30_000, queryKey: getGetTimelineQueryKey(range) },
  });
  const { data: conflicts } = useGetTimelineConflicts(range, {
    query: {
      refetchInterval: 30_000,
      queryKey: getGetTimelineConflictsQueryKey(range),
    },
  });

  const items = timeline?.items ?? [];
  const conflictPairs = conflicts?.conflicts ?? [];
  const conflictIds = new Set<string>(
    conflictPairs.flatMap((p) => [p.a.id, p.b.id].filter((x): x is string => !!x)),
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Life Timeline</h1>
          <p className="text-sm text-zinc-500">
            Everything coming up across calendar, tasks, reminders, alarms, and orders.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-zinc-200 bg-white p-1 text-xs">
          {[12, 24, 48, 72].map((h) => (
            <button
              key={h}
              onClick={() => setHours(h)}
              className={`rounded px-2 py-1 ${hours === h ? "bg-indigo-50 text-indigo-700" : "text-zinc-500 hover:text-zinc-900"}`}
            >
              {h}h
            </button>
          ))}
        </div>
      </header>

      {conflictPairs.length > 0 && (
        <section className="rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle className="h-4 w-4" />
            {conflictPairs.length} scheduling conflict{conflictPairs.length === 1 ? "" : "s"}
          </div>
          <ul className="space-y-1 text-xs text-amber-900">
            {conflictPairs.slice(0, 5).map((p: typeof conflictPairs[number], i: number) => (
              <li key={i}>
                <strong>{p.a.title}</strong> overlaps <strong>{p.b.title}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
          <Calendar className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-800">Upcoming</h2>
          <span className="ml-auto text-[11px] text-zinc-400">
            {items.length} item{items.length === 1 ? "" : "s"}
          </span>
        </div>
        <ul className="divide-y divide-zinc-100">
          {isLoading && (
            <li className="px-4 py-6 text-center text-sm text-zinc-400">Loading…</li>
          )}
          {!isLoading && items.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-zinc-400">
              Nothing scheduled in the next {hours} hours.
            </li>
          )}
          {items.map((it) => {
            const isConflict = conflictIds.has(it.id);
            return (
              <li
                key={`${it.kind}:${it.id}`}
                className={`flex items-start gap-3 px-4 py-3 ${isConflict ? "bg-amber-50/40" : ""}`}
              >
                <span className="mt-0.5 inline-flex w-32 shrink-0 items-center gap-1 text-xs text-zinc-500">
                  <Clock className="h-3 w-3" />
                  {fmtTime(it.at)}
                </span>
                <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${KIND_COLOR[it.kind] ?? "bg-zinc-100 text-zinc-600"}`}>
                  {it.kind.replace(/_/g, " ")}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-zinc-900">{it.title}</p>
                  {it.subtitle && <p className="text-xs text-zinc-500">{it.subtitle}</p>}
                </div>
                {it.severity && it.severity !== "info" && (
                  <span className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${SEVERITY_COLOR[it.severity]}`}>
                    {it.severity}
                  </span>
                )}
                {isConflict && (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
