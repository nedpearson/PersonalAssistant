import { useState } from "react";
import { CheckSquare2, Plus, Circle } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { id: "today", label: "Today", count: 0, accent: "text-amber-600" },
  { id: "upcoming", label: "Upcoming", count: 0, accent: "text-blue-600" },
  { id: "someday", label: "Someday", count: 0, accent: "text-zinc-500" },
  { id: "done", label: "Done", count: 0, accent: "text-zinc-400" },
];

export default function TasksPage() {
  const { toast } = useToast();
  const [activeCategory, setActiveCategory] = useState("today");

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Task management will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50">
            <CheckSquare2 className="h-5 w-5 text-amber-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Tasks</h1>
            <p className="text-xs text-zinc-500">To-dos, reminders, and action items</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status="coming-soon" />
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <button
                  disabled
                  className="flex cursor-not-allowed items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Task
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Task creation coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        <aside className="hidden w-44 shrink-0 border-r border-zinc-100 bg-white p-3 md:block">
          <p className="mb-1 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Lists</p>
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => {
                setActiveCategory(cat.id);
                showComingSoon();
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors",
                activeCategory === cat.id
                  ? "bg-zinc-100 font-medium text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-50",
              )}
            >
              <span>{cat.label}</span>
              <span className="text-xs text-zinc-400">{cat.count}</span>
            </button>
          ))}
        </aside>

        <div className="flex flex-1 flex-col overflow-auto">
          <div className="border-b border-zinc-100 bg-white px-6 py-3 md:hidden">
            <div className="flex gap-1 overflow-x-auto">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    showComingSoon();
                  }}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1 text-xs font-medium transition-colors",
                    activeCategory === cat.id
                      ? "bg-zinc-900 text-white"
                      : "bg-zinc-100 text-zinc-600",
                  )}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<CheckSquare2 className="h-6 w-6 text-zinc-400" />}
              title="No tasks yet"
              description="Tasks will sync from AI suggestions, emails, and manual entry. This feature is coming soon."
              action={
                <button
                  onClick={showComingSoon}
                  className="rounded-lg border border-zinc-200 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50"
                >
                  Learn more
                </button>
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}
