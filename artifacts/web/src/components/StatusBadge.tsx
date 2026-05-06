import { cn } from "@/lib/utils";

type Status = string;

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-50 text-amber-700 border-amber-200",
  active: "bg-emerald-50 text-emerald-700 border-emerald-200",
  done: "bg-zinc-50 text-zinc-500 border-zinc-200",
  error: "bg-red-50 text-red-600 border-red-200",
  syncing: "bg-blue-50 text-blue-600 border-blue-200",
  "coming-soon": "bg-violet-50 text-violet-600 border-violet-200",
  new: "bg-indigo-50 text-indigo-700 border-indigo-200",
  draft: "bg-zinc-50 text-zinc-500 border-zinc-200",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  active: "Active",
  done: "Done",
  error: "Error",
  syncing: "Syncing",
  "coming-soon": "Coming soon",
  new: "New",
  draft: "Draft",
};

export function StatusBadge({
  status,
  label,
  className,
}: {
  status: Status;
  label?: string;
  className?: string;
}) {
  const style = STATUS_STYLES[status] ?? "bg-zinc-50 text-zinc-600 border-zinc-200";
  const text = label ?? STATUS_LABELS[status] ?? status;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        style,
        className,
      )}
    >
      {text}
    </span>
  );
}
