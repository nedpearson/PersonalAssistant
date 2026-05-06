import { useState } from "react";
import { FileText, Plus, Sparkles, Mail, Mic, PenLine, Search } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { id: "all", label: "All Notes", icon: FileText, count: 0 },
  { id: "ai", label: "AI Summaries", icon: Sparkles, count: 0 },
  { id: "email", label: "Email Digests", icon: Mail, count: 0 },
  { id: "voice", label: "Voice Notes", icon: Mic, count: 0 },
  { id: "manual", label: "Manual", icon: PenLine, count: 0 },
];

export default function NotesPage() {
  const { toast } = useToast();
  const [activeCategory, setActiveCategory] = useState("all");

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Notes will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100">
            <FileText className="h-5 w-5 text-zinc-600" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Notes</h1>
            <p className="text-xs text-zinc-500">AI summaries, email digests, and voice notes</p>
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
                  New Note
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Note creation coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="hidden w-48 shrink-0 border-r border-zinc-100 bg-white p-3 md:block">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="block mb-2">
                <button
                  disabled
                  className="flex w-full cursor-not-allowed items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-400"
                >
                  <Search className="h-3 w-3" />
                  Search notes…
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Search coming soon</TooltipContent>
          </Tooltip>
          {CATEGORIES.map((cat) => {
            const Icon = cat.icon;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setActiveCategory(cat.id);
                  if (cat.count === 0) showComingSoon();
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                  activeCategory === cat.id
                    ? "bg-zinc-100 font-medium text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-50",
                )}
              >
                <Icon className="h-3.5 w-3.5 text-zinc-400" />
                <span className="flex-1 text-left">{cat.label}</span>
                <span className="text-xs text-zinc-400">{cat.count}</span>
              </button>
            );
          })}
        </aside>

        {/* Main */}
        <div className="flex flex-1 items-center justify-center">
          <EmptyState
            icon={<FileText className="h-6 w-6 text-zinc-400" />}
            title="No notes yet"
            description="Notes will be generated automatically from your AI conversations, emails, and voice recordings."
            action={
              <button
                onClick={showComingSoon}
                className="rounded-lg border border-zinc-200 px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-50 transition-colors"
              >
                Learn more
              </button>
            }
          />
        </div>
      </div>
    </div>
  );
}
