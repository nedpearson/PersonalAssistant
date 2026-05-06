import { UtensilsCrossed, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { format, startOfWeek, addDays } from "date-fns";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner"] as const;

export default function MealsPage() {
  const { toast } = useToast();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));

  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Meal planning will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50">
            <UtensilsCrossed className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Meals</h1>
            <p className="text-xs text-zinc-500">Plan your weekly meals and generate grocery lists</p>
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
                  Plan Week
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Meal planning coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        {/* Week nav */}
        <div className="flex items-center justify-between border-b border-zinc-100 bg-white px-6 py-3">
          <button
            onClick={() => setWeekStart((w) => addDays(w, -7))}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <p className="text-sm font-medium text-zinc-700">
            {format(weekStart, "MMM d")} – {format(addDays(weekStart, 6), "MMM d, yyyy")}
          </p>
          <button
            onClick={() => setWeekStart((w) => addDays(w, 7))}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Meal grid */}
        <div className="overflow-x-auto">
          <div className="min-w-[700px]">
            {/* Day headers */}
            <div className="grid border-b border-zinc-100 bg-zinc-50" style={{ gridTemplateColumns: "80px repeat(7, 1fr)" }}>
              <div className="border-r border-zinc-100 p-3" />
              {days.map((day) => (
                <div
                  key={day.toISOString()}
                  className={cn(
                    "border-r border-zinc-100 p-3 text-center last:border-r-0",
                    format(day, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd") &&
                      "bg-indigo-50",
                  )}
                >
                  <p className="text-xs font-medium text-zinc-500">{format(day, "EEE")}</p>
                  <p
                    className={cn(
                      "text-sm font-semibold",
                      format(day, "yyyy-MM-dd") === format(new Date(), "yyyy-MM-dd")
                        ? "text-indigo-600"
                        : "text-zinc-800",
                    )}
                  >
                    {format(day, "d")}
                  </p>
                </div>
              ))}
            </div>

            {/* Meal rows */}
            {MEAL_TYPES.map((meal) => (
              <div
                key={meal}
                className="grid border-b border-zinc-100"
                style={{ gridTemplateColumns: "80px repeat(7, 1fr)" }}
              >
                <div className="flex items-center border-r border-zinc-100 px-3 py-4">
                  <span className="text-xs font-medium text-zinc-400">{meal}</span>
                </div>
                {days.map((day) => (
                  <div
                    key={day.toISOString()}
                    className="border-r border-zinc-100 p-2 last:border-r-0"
                  >
                    <button
                      onClick={showComingSoon}
                      className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-zinc-200 py-3 text-zinc-300 hover:border-zinc-400 hover:text-zinc-500 transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
