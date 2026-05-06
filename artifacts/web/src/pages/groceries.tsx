import { useState } from "react";
import { ShoppingCart, Plus, ChevronDown, ChevronRight } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const CATEGORIES = [
  { id: "produce", label: "Produce", emoji: "🥦", count: 0 },
  { id: "dairy", label: "Dairy & Eggs", emoji: "🥛", count: 0 },
  { id: "meat", label: "Meat & Seafood", emoji: "🥩", count: 0 },
  { id: "pantry", label: "Pantry", emoji: "🫙", count: 0 },
  { id: "beverages", label: "Beverages", emoji: "🧃", count: 0 },
  { id: "frozen", label: "Frozen", emoji: "🧊", count: 0 },
];

export default function GroceriesPage() {
  const { toast } = useToast();
  const [expanded, setExpanded] = useState<string | null>("produce");

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Grocery management will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50">
            <ShoppingCart className="h-5 w-5 text-emerald-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Groceries</h1>
            <p className="text-xs text-zinc-500">Shopping list synced with meals and DoorDash</p>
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
                  Add Item
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Grocery management coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-4">
        <div className="mx-auto max-w-2xl space-y-2">
          {CATEGORIES.map((cat) => (
            <div key={cat.id} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
              <button
                onClick={() => {
                  setExpanded(expanded === cat.id ? null : cat.id);
                }}
                className="flex w-full items-center justify-between px-4 py-3 hover:bg-zinc-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="text-lg">{cat.emoji}</span>
                  <span className="text-sm font-medium text-zinc-800">{cat.label}</span>
                  <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500">
                    {cat.count}
                  </span>
                </div>
                {expanded === cat.id ? (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-zinc-400" />
                )}
              </button>
              {expanded === cat.id && (
                <div className="border-t border-zinc-100 px-4 py-3">
                  <p className="mb-3 text-xs text-zinc-400">No items in {cat.label.toLowerCase()}</p>
                  <button
                    onClick={showComingSoon}
                    className="flex items-center gap-1.5 rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-xs text-zinc-500 hover:border-zinc-400 hover:text-zinc-700 transition-colors w-full"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add {cat.label.toLowerCase()} item
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
