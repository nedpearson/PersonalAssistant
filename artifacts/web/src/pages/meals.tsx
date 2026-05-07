import { UtensilsCrossed, ChevronLeft, ChevronRight, X, Loader2, BookOpen, Sparkles, ShoppingCart, Truck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { format, startOfWeek, addDays } from "date-fns";
import {
  useGetMealPlanForWeek,
  useUpsertMealPlanEntry,
  useDeleteMealPlanEntry,
  useListRecipes,
  useFindCookableRecipes,
  useSuggestMeals,
  usePushMissingToGroceries,
  usePushMissingToDoordash,
  getGetMealPlanForWeekQueryKey,
  getListGroceryItemsQueryKey,
} from "@workspace/api-client-react";
import type {
  MealPlanEntry,
  Recipe,
  UpsertMealPlanEntryRequestMealType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const MEAL_TYPES = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
] as const;

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function entryLabel(e: MealPlanEntry | undefined): string | null {
  if (!e) return null;
  if (e.recipeName) return e.recipeName;
  if (e.notes) {
    const m = e.notes.match(/^label:\s*(.+)$/m);
    if (m) return m[1].trim();
  }
  return "Planned";
}

export default function MealsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const weekStartStr = isoDate(weekStart);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  const planQuery = useGetMealPlanForWeek({ weekStart: weekStartStr });
  const entries = planQuery.data?.entries ?? [];
  const entryByKey = useMemo(() => {
    const m = new Map<string, MealPlanEntry>();
    for (const e of entries) m.set(`${e.scheduledDate}|${e.mealType}`, e);
    return m;
  }, [entries]);

  const recipesQuery = useListRecipes();
  const recipes: Recipe[] = (recipesQuery.data?.recipes ?? []) as Recipe[];

  const cookable = useFindCookableRecipes();
  const plannedRecipeIdsKey = useMemo(
    () => Array.from(new Set(entries.filter((e) => e.recipeId).map((e) => e.recipeId!))).sort().join(","),
    [entries],
  );
  useEffect(() => {
    cookable.mutate({ data: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr, plannedRecipeIdsKey]);
  const cookableNames = new Set<string>(
    (cookable.data?.cookableNow ?? []).map((r: { name: string }) => r.name),
  );
  const missingByRecipeId = useMemo(() => {
    const m = new Map<string, number>();
    const buckets = [
      cookable.data?.cookableNow ?? [],
      cookable.data?.almostCookable ?? [],
      cookable.data?.others ?? [],
    ];
    for (const bucket of buckets) {
      for (const r of bucket) m.set(r.recipeId, r.missingCount);
    }
    return m;
  }, [cookable.data]);

  const invalidate = () => qc.invalidateQueries({ queryKey: getGetMealPlanForWeekQueryKey({ weekStart: weekStartStr }) });
  const upsert = useUpsertMealPlanEntry({
    mutation: {
      onSuccess: () => { invalidate(); setPicker(null); setSearch(""); },
      onError: () => toast({ title: "Failed", description: "Could not save meal", variant: "destructive" }),
    },
  });
  const remove = useDeleteMealPlanEntry({
    mutation: {
      onSuccess: invalidate,
      onError: () => toast({ title: "Failed", description: "Could not clear meal", variant: "destructive" }),
    },
  });
  const suggest = useSuggestMeals({
    mutation: {
      onSuccess: async (res) => {
        const cooks = res.suggestions?.cook ?? [];
        if (!cooks.length) {
          toast({ title: "No suggestions", description: res.spokenReply || "Add a few recipes first." });
          return;
        }
        const slots = days.map((d) => isoDate(d));
        const existingDinners = new Set(
          entries.filter((e) => e.mealType === "dinner").map((e) => e.scheduledDate),
        );
        const open = slots.filter((s) => !existingDinners.has(s));
        const toFill = Math.min(open.length, cooks.length);
        for (let i = 0; i < toFill; i++) {
          const c = cooks[i]!;
          await upsert.mutateAsync({
            data: {
              weekStart: weekStartStr,
              scheduledDate: open[i]!,
              mealType: "dinner" as UpsertMealPlanEntryRequestMealType,
              recipeId: c.recipeId ?? null,
              recipeName: c.recipeId ? null : c.name,
            },
          });
        }
        toast({
          title: toFill > 0 ? "Meals planned" : "Already planned",
          description: toFill > 0
            ? `Added ${toFill} dinner${toFill === 1 ? "" : "s"} to this week.`
            : res.spokenReply || "Your dinners are already planned.",
        });
      },
      onError: () => toast({ title: "Failed", description: "Could not get suggestions", variant: "destructive" }),
    },
  });
  const bulkSendingRef = useRef(false);
  const pushMissingDoordash = usePushMissingToDoordash({
    mutation: {
      onSuccess: (res) => toast({
        title: res.itemCount > 0 ? "DoorDash draft created" : "Already cookable",
        description: res.spokenReply || `${res.itemCount} item(s) added to ${res.storeName ?? "draft"}.`,
      }),
      onError: () => toast({ title: "Failed", description: "Could not create DoorDash draft", variant: "destructive" }),
    },
  });
  const pushMissing = usePushMissingToGroceries({
    mutation: {
      onSuccess: (res) => {
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        if (bulkSendingRef.current) return;
        toast({
          title: res.addedCount > 0 ? "Sent to groceries" : "Already cookable",
          description: res.addedCount > 0
            ? `Added ${res.addedCount} missing item${res.addedCount === 1 ? "" : "s"} to your default list.`
            : "Nothing was missing — you can cook this now!",
        });
      },
      onError: () => {
        if (bulkSendingRef.current) return;
        toast({ title: "Failed", description: "Could not push missing ingredients", variant: "destructive" });
      },
    },
  });

  const [picker, setPicker] = useState<{ date: string; mealType: string } | null>(null);
  const [search, setSearch] = useState("");
  const [sendingScope, setSendingScope] = useState<string | null>(null);
  const filtered = recipes.filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()));

  async function sendMissingForRecipes(recipeIds: string[], scopeKey: string, scopeLabel: string) {
    const ids = Array.from(new Set(recipeIds));
    if (ids.length === 0) {
      toast({ title: "Nothing planned", description: `No recipes planned for ${scopeLabel}.` });
      return;
    }
    setSendingScope(scopeKey);
    bulkSendingRef.current = true;
    let added = 0;
    let alreadyCookable = 0;
    let failed = 0;
    try {
      for (const recipeId of ids) {
        try {
          const res = await pushMissing.mutateAsync({ data: { recipeId } });
          if ((res.addedCount ?? 0) > 0) added += res.addedCount ?? 0;
          else alreadyCookable += 1;
        } catch {
          failed += 1;
        }
      }
    } finally {
      bulkSendingRef.current = false;
      setSendingScope(null);
    }
    qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
    cookable.mutate({ data: {} });
    if (failed && added === 0 && alreadyCookable === 0) {
      toast({ title: "Failed", description: "Could not send missing ingredients.", variant: "destructive" });
      return;
    }
    const parts: string[] = [];
    if (added) parts.push(`Added ${added} item${added === 1 ? "" : "s"} to your grocery list`);
    if (alreadyCookable) parts.push(`${alreadyCookable} already cookable`);
    if (failed) parts.push(`${failed} failed`);
    toast({
      title: added > 0 ? `Sent missing for ${scopeLabel}` : `Already cookable`,
      description: parts.join(" · ") || "Nothing was missing.",
    });
  }

  function plannedRecipeIdsForDay(dateStr: string): string[] {
    return Array.from(
      new Set(entries.filter((e) => e.scheduledDate === dateStr && e.recipeId).map((e) => e.recipeId!)),
    );
  }
  const weekRecipeIds = useMemo(
    () => Array.from(new Set(entries.filter((e) => e.recipeId).map((e) => e.recipeId!))),
    [entries],
  );
  function plannedRecipeIdsForWeek(): string[] {
    return weekRecipeIds;
  }

  function selectRecipe(recipe: Recipe | null, label?: string) {
    if (!picker) return;
    upsert.mutate({
      data: {
        weekStart: weekStartStr,
        scheduledDate: picker.date,
        mealType: picker.mealType as UpsertMealPlanEntryRequestMealType,
        recipeId: recipe?.id ?? null,
        recipeName: recipe ? null : label ?? null,
        servings: recipe?.servings ?? 1,
      },
    });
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
            <p className="text-xs text-zinc-500">Plan your weekly meals from your saved recipes</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => sendMissingForRecipes(plannedRecipeIdsForWeek(), "week", "this week")}
            disabled={sendingScope !== null || plannedRecipeIdsForWeek().length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-green-300 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
            title="Send all missing ingredients for this week to your default grocery list"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            {sendingScope === "week" ? "Sending…" : "Send week's missing"}
          </button>
          <button
            onClick={() => suggest.mutate({ data: { text: "Suggest meals for this week" } })}
            disabled={suggest.isPending}
            className="flex items-center gap-1.5 rounded-lg border border-orange-300 px-3 py-1.5 text-xs font-medium text-orange-600 hover:bg-orange-50 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {suggest.isPending ? "Thinking…" : "Suggest meals"}
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-auto">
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

        {planQuery.isLoading ? (
          <LoadingState label="Loading meal plan…" />
        ) : planQuery.isError ? (
          <div className="p-6">
            <ErrorState message="Failed to load meal plan." onRetry={() => planQuery.refetch()} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div
                className="grid border-b border-zinc-100 bg-zinc-50"
                style={{ gridTemplateColumns: "100px repeat(7, 1fr)" }}
              >
                <div className="border-r border-zinc-100 p-3" />
                {days.map((day) => {
                  const isToday = isoDate(day) === isoDate(new Date());
                  const dateStr = isoDate(day);
                  const dayRecipeIds = plannedRecipeIdsForDay(dateStr);
                  const dayResolved = dayRecipeIds.every((id) => missingByRecipeId.has(id));
                  const dayMissing = dayRecipeIds.reduce(
                    (sum, id) => sum + (missingByRecipeId.get(id) ?? 0),
                    0,
                  );
                  const scopeKey = `day:${dateStr}`;
                  return (
                    <div
                      key={day.toISOString()}
                      className={cn(
                        "border-r border-zinc-100 p-2 text-center last:border-r-0",
                        isToday && "bg-indigo-50",
                      )}
                    >
                      <p className="text-xs font-medium text-zinc-500">{format(day, "EEE")}</p>
                      <p className={cn("text-sm font-semibold", isToday ? "text-indigo-600" : "text-zinc-800")}>
                        {format(day, "d")}
                      </p>
                      {dayRecipeIds.length > 0 && (
                        <button
                          onClick={() => sendMissingForRecipes(dayRecipeIds, scopeKey, format(day, "EEE MMM d"))}
                          disabled={sendingScope !== null}
                          className="mt-1 flex w-full items-center justify-center gap-0.5 rounded bg-green-50 px-1 py-0.5 text-[9px] font-semibold text-green-700 hover:bg-green-100 disabled:opacity-50"
                          title={`Send ${dayMissing} missing ingredient${dayMissing === 1 ? "" : "s"} to your grocery list`}
                        >
                          <ShoppingCart className="h-2.5 w-2.5" />
                          {sendingScope === scopeKey
                            ? "…"
                            : !dayResolved
                              ? "…"
                              : dayMissing > 0
                                ? `+${dayMissing}`
                                : "Ready"}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {MEAL_TYPES.map((meal) => (
                <div
                  key={meal.id}
                  className="grid border-b border-zinc-100"
                  style={{ gridTemplateColumns: "100px repeat(7, 1fr)" }}
                >
                  <div className="flex items-center border-r border-zinc-100 px-3 py-4">
                    <span className="text-xs font-semibold text-zinc-500">{meal.label}</span>
                  </div>
                  {days.map((day) => {
                    const date = isoDate(day);
                    const entry = entryByKey.get(`${date}|${meal.id}`);
                    const label = entryLabel(entry);
                    return (
                      <div key={date} className="border-r border-zinc-100 p-1.5 last:border-r-0">
                        {entry ? (
                          <div className="group relative h-full rounded-lg border border-orange-200 bg-orange-50 p-2 text-left">
                            <button
                              onClick={() => setPicker({ date, mealType: meal.id })}
                              className="block w-full text-left"
                            >
                              <p className="line-clamp-2 text-xs font-medium text-orange-900">{label}</p>
                            </button>
                            {entry.recipeId && (() => {
                              const slotMissing = missingByRecipeId.get(entry.recipeId);
                              const known = slotMissing !== undefined;
                              const ready = known && slotMissing === 0;
                              return (
                                <>
                                  <div className="mt-1">
                                    <span
                                      className={cn(
                                        "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold",
                                        ready
                                          ? "bg-green-100 text-green-700"
                                          : known
                                            ? "bg-amber-100 text-amber-700"
                                            : "bg-zinc-100 text-zinc-500",
                                      )}
                                    >
                                      {ready
                                        ? "Ready to cook"
                                        : known
                                          ? `${slotMissing} missing`
                                          : "Checking…"}
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    <button
                                      onClick={() => pushMissing.mutate({ data: { recipeId: entry.recipeId! } })}
                                      disabled={ready || sendingScope !== null}
                                      className="flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700 hover:bg-green-200 disabled:opacity-40"
                                      title="Send missing ingredients to groceries"
                                    >
                                      <ShoppingCart className="h-2.5 w-2.5" />
                                      List
                                    </button>
                                    <button
                                      onClick={() => pushMissingDoordash.mutate({ data: { recipeId: entry.recipeId! } })}
                                      disabled={ready || sendingScope !== null}
                                      className="flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-200 disabled:opacity-40"
                                      title="Create DoorDash draft for missing ingredients"
                                    >
                                      <Truck className="h-2.5 w-2.5" />
                                      Order
                                    </button>
                                  </div>
                                </>
                              );
                            })()}
                            <button
                              onClick={() => remove.mutate({ id: entry.id })}
                              aria-label="Clear meal"
                              className="absolute right-1 top-1 rounded p-0.5 text-orange-400 opacity-0 transition-opacity hover:bg-orange-100 hover:text-orange-700 group-hover:opacity-100"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => setPicker({ date, mealType: meal.id })}
                            className="flex h-full min-h-[52px] w-full items-center justify-center rounded-lg border border-dashed border-zinc-200 text-zinc-300 hover:border-orange-300 hover:text-orange-500"
                          >
                            +
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {picker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h3 className="text-sm font-semibold text-zinc-900">
                Pick a recipe — {format(new Date(picker.date), "EEE MMM d")}, {MEAL_TYPES.find((m) => m.id === picker.mealType)?.label}
              </h3>
              <button onClick={() => { setPicker(null); setSearch(""); }} className="rounded p-1 text-zinc-400 hover:bg-zinc-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-4">
              <input
                autoFocus
                placeholder="Search recipes or type a meal name…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-orange-400 focus:outline-none focus:ring-1 focus:ring-orange-400"
              />
              <div className="mt-3 max-h-80 space-y-1 overflow-y-auto">
                {filtered.length === 0 && search.trim() ? (
                  <button
                    onClick={() => selectRecipe(null, search.trim())}
                    className="flex w-full items-center gap-3 rounded-lg border border-dashed border-orange-300 bg-orange-50/50 px-3 py-3 text-left hover:bg-orange-50"
                  >
                    <span className="text-orange-500">+</span>
                    <div className="flex-1">
                      <p className="text-sm font-medium text-zinc-900">Use "{search.trim()}"</p>
                      <p className="text-xs text-zinc-500">Free-text meal label</p>
                    </div>
                  </button>
                ) : null}
                {filtered.map((r) => {
                  const cookable = cookableNames.has(r.name);
                  return (
                    <button
                      key={r.id}
                      onClick={() => selectRecipe(r)}
                      className="flex w-full items-center gap-3 rounded-lg border border-zinc-200 px-3 py-3 text-left hover:bg-orange-50"
                    >
                      <BookOpen className="h-4 w-4 text-orange-500" />
                      <div className="flex-1 min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-900">{r.name}</p>
                        <p className="truncate text-xs text-zinc-500">
                          {(r.category ?? "Recipe") + (r.servings ? ` · ${r.servings} servings` : "")}
                        </p>
                      </div>
                      {cookable && (
                        <span className="rounded-md bg-green-100 px-2 py-0.5 text-[10px] font-semibold text-green-700">
                          Cookable now
                        </span>
                      )}
                    </button>
                  );
                })}
                {recipes.length === 0 && !search.trim() && (
                  <p className="px-3 py-6 text-center text-xs text-zinc-500">
                    No recipes yet. Type a meal name above to plan a custom meal.
                  </p>
                )}
                {upsert.isPending && (
                  <div className="flex items-center justify-center gap-2 py-3 text-xs text-zinc-500">
                    <Loader2 className="h-3 w-3 animate-spin" /> Saving…
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
