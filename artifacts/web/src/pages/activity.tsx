import { useQueryClient } from "@tanstack/react-query";
import {
  useListSyncActivity,
  useGetSyncStatus,
  useListNotifications,
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useDismissNotification,
  getListSyncActivityQueryKey,
  getGetSyncStatusQueryKey,
  getListNotificationsQueryKey,
} from "@workspace/api-client-react";
import { Bell, Activity, X, Check } from "lucide-react";

function rel(iso: string | null | undefined) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return new Date(iso).toLocaleString();
}

const SOURCE_LABEL: Record<string, string> = {
  web: "Desktop",
  mobile: "Mobile",
  siri: "Siri",
  google: "Google",
  ai: "AI",
  doordash: "DoorDash",
  system: "System",
};

export default function ActivityPage() {
  const qc = useQueryClient();
  const { data: status } = useGetSyncStatus({
    query: { refetchInterval: 15_000, queryKey: getGetSyncStatusQueryKey() },
  });
  const { data: activity } = useListSyncActivity(
    { limit: 100 },
    { query: { refetchInterval: 15_000, queryKey: getListSyncActivityQueryKey({ limit: 100 }) } },
  );
  const { data: notifs } = useListNotifications(
    { limit: 100 },
    { query: { refetchInterval: 15_000, queryKey: getListNotificationsQueryKey({ limit: 100 }) } },
  );

  const markAll = useMarkAllNotificationsRead({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const markOne = useMarkNotificationRead({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const dismiss = useDismissNotification({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });

  const events = activity?.items ?? [];
  const items = notifs?.items ?? [];
  const unreadCount = items.filter((n) => !n.readAt).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Activity</h1>
          <p className="text-sm text-zinc-500">
            Cross-device changes, voice commands, and notifications.
          </p>
        </div>
        <div className="text-right text-xs text-zinc-500">
          <div>Last event: {rel(status?.lastEventAt ?? null)}</div>
          <div>{status?.totalEvents ?? 0} events total</div>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-6">
        {([
          ["Tasks", status?.perDomain?.tasks],
          ["Calendar", status?.perDomain?.events],
          ["DoorDash", status?.perDomain?.doordash],
          ["Navigation", status?.perDomain?.navigation],
          ["Voice", status?.perDomain?.voice],
          ["Notifications", status?.perDomain?.notifications],
        ] as const).map(([label, ts]) => (
          <div
            key={label}
            className="rounded-lg border border-zinc-200 bg-white p-3 text-xs"
          >
            <div className="font-medium text-zinc-700">{label}</div>
            <div className="text-zinc-500">{rel(ts)}</div>
          </div>
        ))}
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-zinc-400" />
            <h2 className="text-sm font-semibold text-zinc-800">
              Notifications {unreadCount > 0 && (
                <span className="ml-1 rounded-full bg-indigo-100 px-1.5 py-0.5 text-[10px] text-indigo-700">
                  {unreadCount}
                </span>
              )}
            </h2>
          </div>
          <button
            onClick={() => markAll.mutate()}
            disabled={unreadCount === 0 || markAll.isPending}
            className="text-xs text-indigo-600 hover:underline disabled:text-zinc-300 disabled:no-underline"
          >
            Mark all read
          </button>
        </div>
        <ul className="divide-y divide-zinc-100">
          {items.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-zinc-400">
              No notifications yet.
            </li>
          )}
          {items.map((n) => (
            <li key={n.id} className={`flex items-start gap-3 px-4 py-3 ${n.readAt ? "opacity-60" : ""}`}>
              <span className="mt-1 inline-block rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-600">
                {n.category.replace(/_/g, " ")}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-900">{n.title}</p>
                {n.body && <p className="text-xs text-zinc-500">{n.body}</p>}
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {n.scheduledFor ? `for ${rel(n.scheduledFor as string)}` : rel(n.createdAt)} · {SOURCE_LABEL[n.source] ?? n.source}
                </p>
              </div>
              <div className="flex items-center gap-1">
                {!n.readAt && (
                  <button
                    onClick={() => markOne.mutate({ id: n.id })}
                    title="Mark read"
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => dismiss.mutate({ id: n.id })}
                  title="Dismiss"
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-rose-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
          <Activity className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-800">Recent activity</h2>
        </div>
        <ul className="divide-y divide-zinc-100">
          {events.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-zinc-400">
              No activity yet.
            </li>
          )}
          {events.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-xs">
              <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-600">
                {SOURCE_LABEL[e.source] ?? e.source}
              </span>
              <span className="font-medium text-zinc-700">
                {e.objectType.replace(/_/g, " ")} · {e.operation}
              </span>
              <span className="truncate text-zinc-500">
                {e.payload ? JSON.stringify(e.payload).slice(0, 120) : ""}
              </span>
              <span className="ml-auto shrink-0 text-zinc-400">
                {rel(e.appliedAt)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
