import {
  useGetSyncStatus,
  useGetNotificationUnreadCount,
  getGetSyncStatusQueryKey,
  getGetNotificationUnreadCountQueryKey,
} from "@workspace/api-client-react";
import { Link } from "wouter";
import { Activity, Bell } from "lucide-react";

function relativeTime(iso: string | null | undefined): string {
  if (!iso) return "no events yet";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 5_000) return "just now";
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return `${Math.floor(ms / 86_400_000)}d ago`;
}

export function SyncStatusBadge() {
  const { data: status } = useGetSyncStatus({
    query: { refetchInterval: 30_000, staleTime: 15_000, queryKey: getGetSyncStatusQueryKey() },
  });
  const { data: unread } = useGetNotificationUnreadCount({
    query: {
      refetchInterval: 30_000,
      staleTime: 15_000,
      queryKey: getGetNotificationUnreadCountQueryKey(),
    },
  });

  const last = status?.lastEventAt ?? null;
  const total = status?.totalEvents ?? 0;
  const unreadCount = unread?.count ?? 0;

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/activity"
        className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition-colors"
        title={`${total} sync events total`}
      >
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 animate-ping" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
        </span>
        <Activity className="h-3 w-3 text-zinc-400" />
        <span>Synced · {relativeTime(last)}</span>
      </Link>
      <Link
        href="/activity"
        className="flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] text-zinc-600 hover:border-zinc-300 hover:text-zinc-900 transition-colors"
      >
        <Bell className="h-3 w-3 text-zinc-400" />
        <span>{unreadCount}</span>
      </Link>
    </div>
  );
}
