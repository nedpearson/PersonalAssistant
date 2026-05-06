import { useState, useCallback } from "react";
import { format, isToday, isYesterday } from "date-fns";
import {
  useSyncEmail,
  useListEmailThreads,
  useGetEmailThreadMessages,
  getListEmailThreadsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { EmailThreadItem, EmailMessageItem } from "@workspace/api-client-react";

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, "h:mm a");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "MMM d");
}

function senderName(from: string | null | undefined): string {
  if (!from) return "Unknown";
  const match = from.match(/^"?([^"<]+)"?\s*<?/);
  return match ? match[1].trim() : from.split("@")[0];
}

function CategoryTab({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
        active
          ? "border-indigo-600 text-indigo-600"
          : "border-transparent text-zinc-500 hover:text-zinc-800"
      }`}
    >
      {label}
    </button>
  );
}

function ThreadRow({
  thread,
  active,
  onClick,
}: {
  thread: EmailThreadItem;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full text-left px-4 py-3 border-b border-zinc-100 transition-colors hover:bg-zinc-50 ${
        active ? "bg-indigo-50 border-l-2 border-l-indigo-500" : ""
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-zinc-900 truncate flex-1">
          {thread.subject || "(no subject)"}
        </span>
        <span className="text-xs text-zinc-400 shrink-0">
          {formatDate(thread.lastMessageAt)}
        </span>
      </div>
      {thread.snippet && (
        <p className="mt-0.5 text-xs text-zinc-500 truncate">{thread.snippet}</p>
      )}
      <div className="mt-1 flex items-center gap-1">
        <span
          className={`inline-block h-1.5 w-1.5 rounded-full ${
            thread.category === "inbox" ? "bg-indigo-500" : "bg-zinc-300"
          }`}
        />
        <span className="text-[10px] text-zinc-400 capitalize">{thread.category}</span>
      </div>
    </button>
  );
}

function MessageView({ message }: { message: EmailMessageItem }) {
  const [expanded, setExpanded] = useState(false);
  const body = message.bodyText ?? message.snippet ?? "";
  const truncated = body.length > 800 && !expanded;

  return (
    <div className="rounded-xl border border-zinc-100 bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-zinc-900">{senderName(message.from)}</p>
          <p className="text-xs text-zinc-400">{message.from}</p>
        </div>
        <span className="text-xs text-zinc-400 shrink-0">
          {message.receivedAt ? format(new Date(message.receivedAt), "MMM d, yyyy h:mm a") : ""}
        </span>
      </div>
      {message.to && (
        <p className="mb-3 text-xs text-zinc-500">
          <span className="font-medium">To:</span> {message.to}
        </p>
      )}
      <div className="border-t border-zinc-100 pt-3">
        <p className="whitespace-pre-wrap text-sm text-zinc-700 leading-relaxed">
          {truncated ? body.slice(0, 800) + "…" : body}
        </p>
        {body.length > 800 && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="mt-2 text-xs text-indigo-600 hover:underline"
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
      </div>
    </div>
  );
}

function ThreadDetail({ thread }: { thread: EmailThreadItem }) {
  const { data, isLoading } = useGetEmailThreadMessages(thread.id);
  const messages = data?.messages ?? [];

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-zinc-200 bg-white px-6 py-4">
        <h2 className="text-base font-semibold text-zinc-900">
          {thread.subject || "(no subject)"}
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500 capitalize">
          {thread.category} · {messages.length} message{messages.length !== 1 ? "s" : ""}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {isLoading ? (
          <div className="text-sm text-zinc-400">Loading messages…</div>
        ) : messages.length === 0 ? (
          <div className="text-sm text-zinc-400">No messages found.</div>
        ) : (
          messages.map((msg) => <MessageView key={msg.id} message={msg} />)
        )}
      </div>
    </div>
  );
}

const CATEGORIES = [
  { key: "inbox", label: "Inbox" },
  { key: "sent", label: "Sent" },
  { key: "other", label: "Other" },
];

export default function EmailPage() {
  const [category, setCategory] = useState("inbox");
  const [selectedThread, setSelectedThread] = useState<EmailThreadItem | null>(null);

  const { data, isLoading } = useListEmailThreads({ category });
  const syncMutation = useSyncEmail();
  const qc = useQueryClient();

  const threads = data?.threads ?? [];

  const handleSync = useCallback(async () => {
    await syncMutation.mutateAsync({ data: { maxThreads: 50, query: "in:inbox OR in:sent" } });
    await qc.invalidateQueries({ queryKey: getListEmailThreadsQueryKey() });
  }, [syncMutation, qc]);

  return (
    <div className="flex h-full flex-col">
      {/* Top header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-3">
        <h1 className="text-lg font-semibold text-zinc-900">Gmail</h1>
        <button
          onClick={handleSync}
          disabled={syncMutation.isPending}
          className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {syncMutation.isPending ? "Syncing…" : "↻ Sync Gmail"}
        </button>
      </div>

      {/* Category tabs */}
      <div className="flex border-b border-zinc-200 bg-white px-4">
        {CATEGORIES.map(({ key, label }) => (
          <CategoryTab
            key={key}
            label={label}
            active={category === key}
            onClick={() => {
              setCategory(key);
              setSelectedThread(null);
            }}
          />
        ))}
      </div>

      {/* Split pane */}
      <div className="flex flex-1 overflow-hidden">
        {/* Thread list */}
        <div className="w-80 shrink-0 overflow-y-auto border-r border-zinc-200 bg-white">
          {isLoading ? (
            <div className="p-6 text-sm text-zinc-400">Loading…</div>
          ) : threads.length === 0 ? (
            <div className="flex flex-col items-center gap-3 p-10 text-center">
              <p className="text-sm font-medium text-zinc-700">No emails yet</p>
              <p className="text-xs text-zinc-400">Sync your Gmail to see messages here.</p>
              <button
                onClick={handleSync}
                disabled={syncMutation.isPending}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-xs text-zinc-600 hover:bg-zinc-50"
              >
                {syncMutation.isPending ? "Syncing…" : "Sync now"}
              </button>
            </div>
          ) : (
            threads.map((t) => (
              <ThreadRow
                key={t.id}
                thread={t}
                active={selectedThread?.id === t.id}
                onClick={() => setSelectedThread(t)}
              />
            ))
          )}
        </div>

        {/* Message viewer */}
        <div className="flex-1 overflow-hidden bg-zinc-50">
          {selectedThread ? (
            <ThreadDetail thread={selectedThread} />
          ) : (
            <div className="flex h-full items-center justify-center">
              <div className="text-center">
                <p className="text-sm font-medium text-zinc-500">Select a thread to read</p>
                <p className="mt-1 text-xs text-zinc-400">
                  {threads.length} thread{threads.length !== 1 ? "s" : ""} in {category}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
