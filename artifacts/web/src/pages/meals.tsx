import { useEffect, useMemo, useState } from "react";
import {
  UtensilsCrossed,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Tag,
  AlertCircle,
  X,
  Loader2,
  BookOpen,
  Sparkles,
  ShoppingCart,
  Truck,
  Check,
} from "lucide-react";
import { format, startOfWeek, addDays, parseISO } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListMealPlans,
  useGetMealPlan,
  useCreateMealPlan,
  useDeleteMealPlan,
  useCreateMealPlanEntry,
  useDeleteMealPlanEntry,
  useListMealPreferences,
  useCreateMealPreference,
  useDeleteMealPreference,
  usePushMissingToDoordashBulk,
  useListRecipes,
  useGetMissingCountsForRecipes,
  useSuggestMeals,
  usePushMissingToGroceries,
  usePushMissingToGroceriesBulk,
  getListMealPlansQueryKey,
  getGetMealPlanQueryKey,
  getListMealPreferencesQueryKey,
  getListGroceryItemsQueryKey,
  getMissingIngredients,
  useListPantryStaples,
  getListPantryStaplesQueryKey,
} from "@workspace/api-client-react";
import type {
  MealPlanItem,
  MealPlanEntryItem,
  MealPreferenceItem,
  Recipe,
  MissingIngredient,
} from "@workspace/api-client-react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;
type MealType = (typeof MEAL_TYPES)[number];

const MEAL_COLORS: Record<MealType, string> = {
  breakfast: "bg-amber-50 text-amber-700 border-amber-200",
  lunch: "bg-emerald-50 text-emerald-700 border-emerald-200",
  dinner: "bg-indigo-50 text-indigo-700 border-indigo-200",
  snack: "bg-rose-50 text-rose-700 border-rose-200",
};

function formatSkippedStaples(names: string[], total: number): string {
  if (names.length === 0) return `${total} you usually have`;
  const head = names.slice(0, 3);
  const remaining = total - head.length;
  if (remaining <= 0) return head.join(", ");
  return `${head.join(", ")} and ${remaining} more`;
}

// Mirror of server-side `normalizeStapleName` so client-side staple matching
// uses the exact same key as the learned-preferences row keys.
function normalizeIngredient(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

const SEVERITY_COLORS: Record<string, string> = {
  preference: "bg-blue-50 text-blue-700",
  dislike: "bg-amber-50 text-amber-700",
  allergy: "bg-red-50 text-red-700",
};

function PlanSelector({
  plans,
  selectedId,
  onSelect,
  onCreate,
  creating,
}: {
  plans: MealPlanItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onCreate: (name: string, weekStart: string) => Promise<void>;
  creating: boolean;
}) {
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState("");
  const [weekStart] = useState(() => format(startOfWeek(new Date(), { weekStartsOn: 1 }), "yyyy-MM-dd"));

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreate(newName.trim(), weekStart);
    setNewName("");
    setShowForm(false);
  }

  return (
    <div className="flex items-center gap-2">
      <select
        value={selectedId ?? ""}
        onChange={(e) => onSelect(e.target.value)}
        className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-700 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      >
        <option value="" disabled>Select a plan…</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({format(parseISO(p.weekStart), "MMM d")})
          </option>
        ))}
      </select>
      {showForm ? (
        <form onSubmit={handleCreate} className="flex items-center gap-2">
          <input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Plan name…"
            className="w-36 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-700 outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
          />
          <button
            type="submit"
            disabled={creating || !newName.trim()}
            className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-600 disabled:opacity-50 transition-colors"
          >
            {creating ? "…" : "Create"}
          </button>
          <button type="button" onClick={() => setShowForm(false)} className="text-xs text-zinc-500 hover:text-zinc-800">
            Cancel
          </button>
        </form>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-1.5 rounded-lg border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-500 hover:border-orange-400 hover:text-orange-600 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          New plan
        </button>
      )}
    </div>
  );
}

function EntryCell({
  entry,
  planId,
  onDelete,
}: {
  entry: MealPlanEntryItem | undefined;
  planId: string;
  onDelete: () => void;
}) {
  if (!entry) return null;
  return (
    <div className={cn("flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium", MEAL_COLORS[entry.mealType as MealType] ?? "bg-zinc-50 text-zinc-700 border-zinc-200")}>
      <span className="truncate flex-1">{entry.recipeName ?? "Custom meal"}</span>
      <button onClick={onDelete} className="shrink-0 text-current opacity-50 hover:opacity-100">
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

function AddEntryCell({
  date,
  mealType,
  planId,
  onAdd,
}: {
  date: string;
  mealType: MealType;
  planId: string;
  onAdd: (date: string, mealType: MealType) => void;
}) {
  return (
    <button
      onClick={() => onAdd(date, mealType)}
      className="flex h-full w-full items-center justify-center rounded-lg border border-dashed border-zinc-200 py-2 text-zinc-300 hover:border-orange-300 hover:text-orange-400 transition-colors"
    >
      <Plus className="h-3 w-3" />
    </button>
  );
}

function AddEntryModal({
  date,
  mealType,
  planId,
  recipes,
  recipesLoading,
  onClose,
  onDone,
}: {
  date: string;
  mealType: MealType;
  planId: string;
  recipes: Recipe[];
  recipesLoading: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const { mutateAsync, isPending } = useCreateMealPlanEntry();
  const [mode, setMode] = useState<"recipe" | "custom">(recipes.length > 0 ? "recipe" : "custom");
  const [modeTouched, setModeTouched] = useState(false);
  useEffect(() => {
    if (!modeTouched && recipes.length > 0 && mode === "custom") setMode("recipe");
  }, [recipes.length, modeTouched, mode]);
  const [search, setSearch] = useState("");
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [customName, setCustomName] = useState("");

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? recipes.filter((r) => r.name.toLowerCase().includes(q) || (r.category ?? "").toLowerCase().includes(q))
      : recipes;
    return list.slice(0, 50);
  }, [recipes, search]);

  const canSubmit =
    mode === "recipe" ? !!selectedRecipeId : true; // custom allows empty (free-form)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      const data =
        mode === "recipe" && selectedRecipeId
          ? { scheduledDate: date, mealType, servings: 1, recipeId: selectedRecipeId }
          : { scheduledDate: date, mealType, servings: 1, notes: customName.trim() || undefined };
      await mutateAsync({ id: planId, data });
      onDone();
    } catch {
      toast({ title: "Failed to add entry", variant: "destructive" });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <form onSubmit={handleSubmit} className="flex max-h-[85vh] w-full max-w-md flex-col rounded-2xl bg-white shadow-xl">
        <div className="border-b border-zinc-100 px-6 py-4">
          <h3 className="text-base font-semibold text-zinc-900">Add meal</h3>
          <p className="text-xs text-zinc-500 mt-1">{format(parseISO(date), "EEEE, MMM d")} · {mealType}</p>
          <div className="mt-3 flex gap-1 rounded-lg bg-zinc-100 p-1">
            <button
              type="button"
              onClick={() => { setModeTouched(true); setMode("recipe"); }}
              className={cn(
                "flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors",
                mode === "recipe" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
              )}
            >
              From my recipes
            </button>
            <button
              type="button"
              onClick={() => { setModeTouched(true); setMode("custom"); }}
              className={cn(
                "flex-1 rounded-md px-3 py-1 text-xs font-medium transition-colors",
                mode === "custom" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-800",
              )}
            >
              Custom
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {mode === "recipe" ? (
            <div className="space-y-3">
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search recipes…"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
              />
              {recipesLoading ? (
                <p className="py-6 text-center text-xs text-zinc-500">Loading recipes…</p>
              ) : recipes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-zinc-200 px-4 py-6 text-center">
                  <BookOpen className="mx-auto h-6 w-6 text-zinc-300" />
                  <p className="mt-2 text-sm text-zinc-700">No recipes yet</p>
                  <p className="mt-1 text-xs text-zinc-500">Add some on the Recipes page, or use Custom for a one-off meal.</p>
                </div>
              ) : filteredRecipes.length === 0 ? (
                <p className="py-6 text-center text-xs text-zinc-500">No recipes match "{search}".</p>
              ) : (
                <ul className="max-h-72 space-y-1 overflow-y-auto">
                  {filteredRecipes.map((r) => {
                    const checked = selectedRecipeId === r.id;
                    return (
                      <li key={r.id}>
                        <label
                          className={cn(
                            "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 transition-colors",
                            checked ? "border-orange-300 bg-orange-50" : "border-zinc-200 hover:bg-zinc-50",
                          )}
                        >
                          <input
                            type="radio"
                            name="recipe"
                            checked={checked}
                            onChange={() => setSelectedRecipeId(r.id)}
                            className="mt-1 h-4 w-4 accent-orange-500"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-zinc-800">{r.name}</p>
                            <p className="truncate text-xs text-zinc-500">
                              {[r.category, r.servings ? `${r.servings} servings` : null]
                                .filter(Boolean)
                                .join(" · ") || "Recipe"}
                            </p>
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ) : (
            <input
              autoFocus
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              placeholder="Meal name (optional)"
              className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
            />
          )}
        </div>

        <div className="flex gap-2 border-t border-zinc-100 px-6 py-4">
          <button
            type="submit"
            disabled={isPending || !canSubmit}
            className="flex-1 rounded-lg bg-orange-500 py-2 text-sm font-medium text-white hover:bg-orange-600 disabled:opacity-50 transition-colors"
          >
            {isPending ? "Adding…" : "Add"}
          </button>
          <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-zinc-200 py-2 text-sm text-zinc-700 hover:bg-zinc-50 transition-colors">
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}

function PreferenceBadge({ pref }: { pref: MealPreferenceItem }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { mutateAsync } = useDeleteMealPreference();
  const [pending, setPending] = useState(false);

  async function handleDelete() {
    setPending(true);
    try {
      await mutateAsync({ id: pref.id });
      await qc.invalidateQueries({ queryKey: getListMealPreferencesQueryKey() });
    } catch {
      toast({ title: "Failed to remove", variant: "destructive" });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium", SEVERITY_COLORS[pref.severity] ?? "bg-zinc-100 text-zinc-700")}>
      <span>{pref.label}: {pref.value}</span>
      <button
        onClick={handleDelete}
        disabled={pending}
        className="opacity-60 hover:opacity-100 transition-opacity"
      >
        ×
      </button>
    </div>
  );
}

function AddPreferenceForm({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreateMealPreference();
  const [label, setLabel] = useState("");
  const [value, setValue] = useState("");
  const [severity, setSeverity] = useState<"preference" | "dislike" | "allergy">("preference");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!label.trim() || !value.trim()) return;
    try {
      await mutateAsync({ data: { label: label.trim(), value: value.trim(), severity } });
      await qc.invalidateQueries({ queryKey: getListMealPreferencesQueryKey() });
      toast({ title: "Preference added" });
      onClose();
    } catch {
      toast({ title: "Failed to add preference", variant: "destructive" });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3">
      <input
        autoFocus
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Category (e.g. Nut)"
        required
        className="w-28 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Value (e.g. peanuts)"
        required
        className="w-36 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      />
      <select
        value={severity}
        onChange={(e) => setSeverity(e.target.value as "preference" | "dislike" | "allergy")}
        className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
      >
        <option value="preference">Preference</option>
        <option value="dislike">Dislike</option>
        <option value="allergy">Allergy</option>
      </select>
      <button
        type="submit"
        disabled={isPending || !label.trim() || !value.trim()}
        className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-600 disabled:opacity-50 transition-colors"
      >
        {isPending ? "…" : "Add"}
      </button>
      <button type="button" onClick={onClose} className="text-xs text-zinc-500 hover:text-zinc-800">
        Cancel
      </button>
    </form>
  );
}

type BulkTarget = "groceries" | "doordash";

function BulkSelectModal({
  target,
  candidates,
  pending,
  onClose,
  onConfirm,
}: {
  target: BulkTarget;
  candidates: { recipeId: string; recipeName: string; scheduledDate: string; mealType: string }[];
  pending: boolean;
  onClose: () => void;
  onConfirm: (recipeIds: string[]) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set(candidates.map((c) => c.recipeId)));
  const isGroceries = target === "groceries";
  const allChecked = selected.size === candidates.length;

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allChecked ? new Set() : new Set(candidates.map((c) => c.recipeId)));
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div>
          <h3 className="text-base font-semibold text-zinc-900">
            {isGroceries ? "Send missing to groceries" : "Order missing on DoorDash"}
          </h3>
          <p className="text-xs text-zinc-500 mt-1">
            Pick which planned recipes to include. All selected by default.
          </p>
        </div>
        <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
          <button
            onClick={toggleAll}
            className="text-xs font-medium text-orange-600 hover:text-orange-800"
          >
            {allChecked ? "Clear all" : "Select all"}
          </button>
          <span className="text-xs text-zinc-400">
            {selected.size} of {candidates.length} selected
          </span>
        </div>
        <div className="max-h-72 overflow-y-auto space-y-1">
          {candidates.map((c) => {
            const checked = selected.has(c.recipeId);
            return (
              <label
                key={`${c.recipeId}-${c.scheduledDate}-${c.mealType}`}
                className={cn(
                  "flex items-start gap-3 rounded-lg border px-3 py-2 cursor-pointer transition-colors",
                  checked ? "border-orange-200 bg-orange-50" : "border-zinc-200 hover:bg-zinc-50",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(c.recipeId)}
                  className="mt-0.5 h-4 w-4 accent-orange-500"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-zinc-800 truncate">{c.recipeName}</p>
                  <p className="text-xs text-zinc-500 capitalize">
                    {format(parseISO(c.scheduledDate), "EEE, MMM d")} · {c.mealType}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={() => onConfirm(Array.from(selected))}
            disabled={pending || selected.size === 0}
            className={cn(
              "flex-1 rounded-lg py-2 text-sm font-medium text-white disabled:opacity-50 transition-colors",
              isGroceries ? "bg-orange-500 hover:bg-orange-600" : "bg-red-500 hover:bg-red-600",
            )}
          >
            {pending ? (isGroceries ? "Sending…" : "Ordering…") : isGroceries ? "Send to groceries" : "Create DoorDash draft"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            className="flex-1 rounded-lg border border-zinc-200 py-2 text-sm text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MealsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [addEntryTarget, setAddEntryTarget] = useState<{ date: string; mealType: MealType } | null>(null);
  const [showAddPref, setShowAddPref] = useState(false);
  const [activeTab, setActiveTab] = useState<"planner" | "preferences">("planner");
  const [bulkTarget, setBulkTarget] = useState<BulkTarget | null>(null);

  const { data: plansData, isLoading: plansLoading, error: plansError, refetch: refetchPlans } = useListMealPlans();
  const { data: planDetail, isLoading: detailLoading } = useGetMealPlan(selectedPlanId ?? "", {
    query: { enabled: !!selectedPlanId, queryKey: getGetMealPlanQueryKey(selectedPlanId ?? "") },
  });
  const { data: prefsData, isLoading: prefsLoading, error: prefsError, refetch: refetchPrefs } = useListMealPreferences();
  const { mutateAsync: createPlan, isPending: creatingPlan } = useCreateMealPlan();
  const { mutateAsync: deletePlanEntry } = useDeleteMealPlanEntry();
  const { mutateAsync: bulkPushDoordash, isPending: bulkPushDoordashPending } = usePushMissingToDoordashBulk();
  const { mutateAsync: bulkPush, isPending: bulkPushPending } = usePushMissingToGroceriesBulk();

  const plans = plansData?.plans ?? [];
  const entries = planDetail?.entries ?? [];
  const prefs = prefsData?.preferences ?? [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = format(new Date(), "yyyy-MM-dd");

  const isoDate = (d: Date) => format(d, "yyyy-MM-dd");

  const recipesQuery = useListRecipes();
  const recipes: Recipe[] = (recipesQuery.data?.recipes ?? []) as Recipe[];

  const missingCounts = useGetMissingCountsForRecipes();
  const weekRecipeIds = useMemo(
    () => Array.from(new Set(entries.filter((e) => e.recipeId).map((e) => e.recipeId!))).sort(),
    [entries],
  );
  const plannedRecipeIdsKey = weekRecipeIds.join(",");
  useEffect(() => {
    if (weekRecipeIds.length === 0) return;
    missingCounts.mutate({ data: { recipeIds: weekRecipeIds } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedPlanId, plannedRecipeIdsKey]);

  function refreshMissingCounts() {
    if (weekRecipeIds.length === 0) return;
    missingCounts.mutate({ data: { recipeIds: weekRecipeIds } });
  }

  const missingByRecipeId = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of missingCounts.data?.counts ?? []) m.set(r.recipeId, r.missingCount);
    return m;
  }, [missingCounts.data]);

  const pushMissing = usePushMissingToGroceries();

  // ----- Send-missing preview state -----
  type PreviewRecipe = { recipeId: string; recipeName: string; missing: MissingIngredient[] };
  type PreviewDestination = "groceries" | "doordash";
  const [preview, setPreview] = useState<{
    scopeLabel: string;
    destination: PreviewDestination;
    loading: boolean;
    submitting: boolean;
    recipes: PreviewRecipe[];
    failedCount: number;
    selected: Set<string>; // key: `${recipeId}::${normalizedName}`
  } | null>(null);

  // Learned "pantry staples" — ingredients the user has previously unchecked.
  // We re-fetch every time the preview opens so newly-learned items are
  // pre-unchecked immediately on subsequent opens.
  const stapleNamesQuery = useListPantryStaples();
  const stapleNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of stapleNamesQuery.data?.staples ?? []) {
      set.add(normalizeIngredient(s.name));
    }
    return set;
  }, [stapleNamesQuery.data]);

  function selectionKey(recipeId: string, name: string): string {
    return `${recipeId}::${normalizeIngredient(name)}`;
  }

  function isStaple(name: string): boolean {
    return stapleNameSet.has(normalizeIngredient(name));
  }

  async function openSendPreview(
    recipeIds: string[],
    scopeLabel: string,
    destination: PreviewDestination = "groceries",
  ) {
    const ids = Array.from(new Set(recipeIds));
    if (ids.length === 0) {
      toast({ title: "Nothing planned", description: `No recipes planned for ${scopeLabel}.` });
      return;
    }
    setPreview({ scopeLabel, destination, loading: true, submitting: false, recipes: [], failedCount: 0, selected: new Set() });
    // Refresh staples in parallel with missing-ingredients lookups so freshly-
    // learned staples are reflected on the next preview open.
    const staplesPromise = stapleNamesQuery.refetch();
    const results = await Promise.all(
      ids.map(async (id) => {
        try {
          const data = await getMissingIngredients(id);
          return { ok: true as const, data };
        } catch {
          return { ok: false as const };
        }
      }),
    );
    const stapleResult = await staplesPromise;
    const stapleSet = new Set<string>();
    for (const s of stapleResult.data?.staples ?? []) {
      stapleSet.add(normalizeIngredient(s.name));
    }
    const recipesOut: PreviewRecipe[] = [];
    const selected = new Set<string>();
    let failedCount = 0;
    for (const r of results) {
      if (!r.ok) { failedCount += 1; continue; }
      recipesOut.push({ recipeId: r.data.recipeId, recipeName: r.data.recipeName, missing: r.data.missing });
      // Pre-uncheck any item the user has previously marked as a staple.
      for (const m of r.data.missing) {
        if (stapleSet.has(normalizeIngredient(m.name))) continue;
        selected.add(selectionKey(r.data.recipeId, m.name));
      }
    }
    setPreview({ scopeLabel, destination, loading: false, submitting: false, recipes: recipesOut, failedCount, selected });
  }

  function togglePreviewItem(recipeId: string, name: string) {
    setPreview((prev) => {
      if (!prev) return prev;
      const next = new Set(prev.selected);
      const key = selectionKey(recipeId, name);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...prev, selected: next };
    });
  }

  function toggleAllForRecipe(recipeId: string, missing: MissingIngredient[], on: boolean) {
    setPreview((prev) => {
      if (!prev) return prev;
      const next = new Set(prev.selected);
      for (const m of missing) {
        const k = selectionKey(recipeId, m.name);
        if (on) next.add(k); else next.delete(k);
      }
      return { ...prev, selected: next };
    });
  }

  async function confirmPreviewSend() {
    if (!preview) return;
    setPreview({ ...preview, submitting: true });

    if (preview.destination === "doordash") {
      // Build a flat allow-list across all recipes and call the bulk DoorDash
      // endpoint exactly once so the result is a single draft.
      const recipeIds = preview.recipes.map((r) => r.recipeId);
      const onlyNames: string[] = [];
      for (const r of preview.recipes) {
        for (const m of r.missing) {
          if (preview.selected.has(selectionKey(r.recipeId, m.name))) {
            onlyNames.push(m.name);
          }
        }
      }
      if (onlyNames.length === 0) {
        // Still call the API with an empty allow-list so the server can learn
        // every unchecked item as a "you usually have this" staple, then bail.
        try {
          await bulkPushDoordash({ data: { recipeIds, onlyNames, recordSkippedAsStaples: true } });
          await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
        } catch {
          // Learning is best-effort — never block the UX.
        }
        setPreview(null);
        toast({ title: "Nothing selected", description: "No items were checked." });
        return;
      }
      try {
        const res = await bulkPushDoordash({ data: { recipeIds, onlyNames, recordSkippedAsStaples: true } });
        await qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
        refreshMissingCounts();
        setPreview(null);
        if (res.status === "nothing_missing" || res.itemCount === 0) {
          toast({ title: "Nothing missing", description: "You can cook all of them now." });
          return;
        }
        const recipeCount = res.results.filter((r) => r.status === "added").length;
        const skipped = res.skippedStapleCount ?? 0;
        const skippedNames = res.skippedStapleNames ?? [];
        const stapleHint = skipped > 0
          ? ` · skipped ${formatSkippedStaples(skippedNames, skipped)}`
          : "";
        toast({
          title: `DoorDash draft ready (${res.itemCount} item${res.itemCount === 1 ? "" : "s"})`,
          description: `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}${res.storeName ? ` · ${res.storeName}` : ""}${stapleHint}.`,
          action: skipped > 0 ? (
            <ToastAction altText="Manage learned staples" onClick={() => { window.location.assign("/settings/memory"); }}>
              Manage
            </ToastAction>
          ) : undefined,
        });
        if (res.deepLinkUrl) {
          window.open(res.deepLinkUrl, "_blank", "noopener,noreferrer");
        }
      } catch {
        setPreview(null);
        toast({ title: "Failed", description: "Could not create DoorDash draft.", variant: "destructive" });
      }
      return;
    }

    // Groceries (default)
    let added = 0;
    let alreadyCookable = 0;
    let failed = 0;
    // Sum + de-dupe skipped staple names across the per-recipe loop. Same
    // ingredient may be skipped by multiple recipes, so dedupe on normalized
    // name (matches server-side normalization).
    let totalSkippedStaples = 0;
    const skippedStapleNamesSeen = new Set<string>();
    const skippedStapleNames: string[] = [];
    for (const r of preview.recipes) {
      const onlyNames = r.missing
        .map((m) => m.name)
        .filter((n) => preview.selected.has(selectionKey(r.recipeId, n)));
      // Even when nothing is selected we still call the API so the server
      // can learn the user's "you usually have this" staples from the
      // unchecked items. The empty-allow-list path returns nothing_missing
      // and adds 0 grocery rows.
      try {
        const res = await pushMissing.mutateAsync({
          data: { recipeId: r.recipeId, onlyNames, recordSkippedAsStaples: true },
        });
        if ((res.addedCount ?? 0) > 0) added += res.addedCount ?? 0;
        else if (onlyNames.length > 0) alreadyCookable += 1;
        for (const name of res.skippedStapleNames ?? []) {
          const norm = normalizeIngredient(name);
          if (skippedStapleNamesSeen.has(norm)) continue;
          skippedStapleNamesSeen.add(norm);
          skippedStapleNames.push(name);
          totalSkippedStaples += 1;
        }
      } catch {
        failed += 1;
      }
    }
    qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
    qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
    refreshMissingCounts();
    setPreview(null);
    if (failed && added === 0 && alreadyCookable === 0) {
      toast({ title: "Failed", description: "Could not send missing ingredients.", variant: "destructive" });
      return;
    }
    const parts: string[] = [];
    if (added) parts.push(`Added ${added} item${added === 1 ? "" : "s" } to your grocery list`);
    if (alreadyCookable) parts.push(`${alreadyCookable} already on your list`);
    if (failed) parts.push(`${failed} failed`);
    if (totalSkippedStaples > 0) {
      parts.push(`skipped ${formatSkippedStaples(skippedStapleNames, totalSkippedStaples)}`);
    }
    toast({
      title: added > 0 ? `Sent missing for ${preview.scopeLabel}` : "Nothing added",
      description: parts.join(" · ") || "No items were selected.",
      action: totalSkippedStaples > 0 ? (
        <ToastAction altText="Manage learned staples" onClick={() => { window.location.assign("/settings/memory"); }}>
          Manage
        </ToastAction>
      ) : undefined,
    });
  }

  function plannedRecipeIdsForWeek() {
    return Array.from(new Set(entries.filter((e) => e.recipeId).map((e) => e.recipeId!)));
  }

  function plannedRecipeIdsForDay(date: string) {
    return Array.from(new Set(entries.filter((e) => e.scheduledDate === date && e.recipeId).map((e) => e.recipeId!)));
  }

  async function handleCreatePlan(name: string, ws: string) {
    try {
      const res = await createPlan({ data: { name, weekStart: ws } });
      await qc.invalidateQueries({ queryKey: getListMealPlansQueryKey() });
      setSelectedPlanId(res.plan.id);
      toast({ title: `Plan "${name}" created` });
    } catch {
      toast({ title: "Failed to create plan", variant: "destructive" });
    }
  }

  const weekCandidates = (() => {
    const weekDates = new Set(days.map((d) => format(d, "yyyy-MM-dd")));
    const seen = new Set<string>();
    const out: { recipeId: string; recipeName: string; scheduledDate: string; mealType: string }[] = [];
    for (const e of entries) {
      if (!e.recipeId || !weekDates.has(e.scheduledDate)) continue;
      if (seen.has(e.recipeId)) continue;
      seen.add(e.recipeId);
      out.push({
        recipeId: e.recipeId,
        recipeName: e.recipeName ?? "Recipe",
        scheduledDate: e.scheduledDate,
        mealType: e.mealType,
      });
    }
    return out.sort((a, b) =>
      a.scheduledDate === b.scheduledDate ? a.mealType.localeCompare(b.mealType) : a.scheduledDate.localeCompare(b.scheduledDate),
    );
  })();

  function handleOrderWeekDoordash() {
    if (!selectedPlanId) return;
    const recipeIds = weekCandidates.map((c) => c.recipeId);
    void openSendPreview(recipeIds, "this week", "doordash");
  }

  function openBulk(target: BulkTarget) {
    if (!selectedPlanId) return;
    if (weekCandidates.length === 0) {
      toast({ title: "No planned recipes this week" });
      return;
    }
    if (target === "doordash") {
      handleOrderWeekDoordash();
    } else {
      setBulkTarget(target);
    }
  }

  async function handleSendWeekMissing(recipeIds: string[]) {
    if (!selectedPlanId || recipeIds.length === 0) return;
    try {
      const res = await bulkPush({ data: { recipeIds } });
      await qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
      const recipeCount = res.results.filter((r) => r.status !== "not_found").length;
      const total = res.totalAdded;
      toast({
        title:
          total > 0
            ? `Added ${total} item${total === 1 ? "" : "s"} to your list`
            : "Nothing missing — you can cook all of them now",
        description:
          total > 0 ? `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}.` : undefined,
      });
    } catch {
      toast({ title: "Failed to send missing ingredients", variant: "destructive" });
    }
  }

  async function handleDeleteEntry(entryId: string) {
    if (!selectedPlanId) return;
    try {
      await deletePlanEntry({ id: selectedPlanId, entryId });
      await qc.invalidateQueries({ queryKey: getGetMealPlanQueryKey(selectedPlanId) });
    } catch {
      toast({ title: "Failed to remove entry", variant: "destructive" });
    }
  }

  function getEntry(date: string, mealType: MealType): MealPlanEntryItem | undefined {
    return entries.find(
      (e) => e.scheduledDate === date && e.mealType === mealType,
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-orange-50">
            <UtensilsCrossed className="h-5 w-5 text-orange-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Meals</h1>
            <p className="text-xs text-zinc-500">Plan your weekly meals and track dietary preferences</p>
          </div>
        </div>
          <button
            onClick={() => openSendPreview(plannedRecipeIdsForWeek(), "this week")}
            disabled={preview !== null || plannedRecipeIdsForWeek().length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-green-300 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-50 disabled:opacity-50"
            title="Preview missing ingredients for this week before sending to your grocery list"
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            Preview week's missing
          </button>
          <button
            onClick={() => handleOrderWeekDoordash()}
            disabled={preview !== null || bulkPushDoordashPending || plannedRecipeIdsForWeek().length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 transition-colors"
            title="Preview missing ingredients for this week before creating a DoorDash draft"
          >
            <Truck className="h-3.5 w-3.5" />
            Order week's missing on DoorDash
          </button>
          <button
            onClick={() => setActiveTab("planner")}
            className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", activeTab === "planner" ? "bg-orange-500 text-white" : "text-zinc-600 hover:bg-zinc-100")}
          >
            Planner
          </button>
          <button
            onClick={() => setActiveTab("preferences")}
            className={cn("rounded-lg px-3 py-1.5 text-xs font-medium transition-colors", activeTab === "preferences" ? "bg-orange-500 text-white" : "text-zinc-600 hover:bg-zinc-100")}
          >
            Preferences
          </button>
      </div>

      <div className="flex-1 overflow-auto">
        {activeTab === "planner" && (
          <>
            {/* Plan selector + week nav */}
            <div className="flex flex-col gap-3 border-b border-zinc-100 bg-white px-6 py-3 sm:flex-row sm:items-center sm:justify-between">
              {plansLoading ? (
                <div className="h-8 w-48 animate-pulse rounded-lg bg-zinc-100" />
              ) : plansError ? (
                <button onClick={() => void refetchPlans()} className="text-xs text-red-500 hover:underline">Retry loading plans</button>
              ) : (
                <PlanSelector
                  plans={plans}
                  selectedId={selectedPlanId}
                  onSelect={setSelectedPlanId}
                  onCreate={handleCreatePlan}
                  creating={creatingPlan}
                />
              )}
              <div className="flex items-center gap-2">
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
                {selectedPlanId && (
                  <>
                  </>
                )}
              </div>
            </div>

            {!selectedPlanId ? (
              <div className="flex flex-1 items-center justify-center py-24">
                <EmptyState
                  icon={<UtensilsCrossed className="h-8 w-8 text-zinc-400" />}
                  title="No meal plan selected"
                  description="Create a new meal plan or select an existing one to get started."
                  className="max-w-sm"
                />
              </div>
            ) : detailLoading ? (
              <LoadingState label="Loading meal plan…" className="py-20" />
            ) : (
              <div className="overflow-x-auto">
                <div className="min-w-[820px]">
                  {/* Day headers */}
                  <div className="grid border-b border-zinc-100 bg-zinc-50" style={{ gridTemplateColumns: "100px repeat(7, 1fr)" }}>
                    <div className="border-r border-zinc-100 p-3" />
                    {days.map((day) => {
                      const ds = format(day, "yyyy-MM-dd");
                      const dayRecipeIds = plannedRecipeIdsForDay(ds);
                      const dayResolved = dayRecipeIds.every((id) => missingByRecipeId.has(id));
                      const dayMissing = dayRecipeIds.reduce(
                        (sum, id) => sum + (missingByRecipeId.get(id) ?? 0),
                        0,
                      );
                      return (
                        <div
                          key={ds}
                          className={cn("border-r border-zinc-100 p-2 text-center last:border-r-0", ds === today && "bg-orange-50")}
                        >
                          <p className="text-xs font-medium text-zinc-500">{format(day, "EEE")}</p>
                          <p className={cn("text-sm font-semibold", ds === today ? "text-orange-600" : "text-zinc-800")}>
                            {format(day, "d")}
                          </p>
                          {dayRecipeIds.length > 0 && (
                            <div className="mt-1 flex flex-col gap-0.5">
                              <button
                                onClick={() => openSendPreview(dayRecipeIds, format(day, "EEE MMM d"))}
                                disabled={preview !== null}
                                className="flex w-full items-center justify-center gap-0.5 rounded bg-green-50 px-1 py-0.5 text-[9px] font-semibold text-green-700 hover:bg-green-100 disabled:opacity-50"
                                title={`Preview ${dayMissing} missing ingredient${dayMissing === 1 ? "" : "s"} before sending to groceries`}
                              >
                                <ShoppingCart className="h-2.5 w-2.5" />
                                {!dayResolved ? "…" : dayMissing > 0 ? `+${dayMissing}` : "Ready"}
                              </button>
                              {dayResolved && dayMissing > 0 && (
                                <button
                                  onClick={() => openSendPreview(dayRecipeIds, format(day, "EEE MMM d"), "doordash")}
                                  disabled={preview !== null}
                                  className="flex w-full items-center justify-center gap-0.5 rounded bg-red-50 px-1 py-0.5 text-[9px] font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                                  title="Preview missing ingredients before creating a DoorDash draft for this day"
                                >
                                  <Truck className="h-2.5 w-2.5" />
                                  Order
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Meal rows */}
                  {MEAL_TYPES.map((mt) => (
                    <div
                      key={mt}
                      className="grid border-b border-zinc-100 last:border-0"
                      style={{ gridTemplateColumns: "100px repeat(7, 1fr)" }}
                    >
                      <div className="flex items-center border-r border-zinc-100 px-3 py-4">
                        <span className="text-xs font-medium capitalize text-zinc-400">{mt}</span>
                      </div>
                      {days.map((day) => {
                        const ds = format(day, "yyyy-MM-dd");
                        const entry = getEntry(ds, mt);
                        return (
                          <div key={ds} className="border-r border-zinc-100 p-2 last:border-r-0 min-h-[60px]">
                            {entry ? (
                              <div className="group relative h-full rounded-lg border border-orange-200 bg-orange-50 p-2 text-left">
                                <EntryCell entry={entry} planId={selectedPlanId} onDelete={() => handleDeleteEntry(entry.id)} />
                                {entry.recipeId && (() => {
                                  const slotMissing = missingByRecipeId.get(entry.recipeId);
                                  const known = slotMissing !== undefined;
                                  const ready = known && slotMissing === 0;
                                  return (
                                    <>
                                      <div className="mt-1">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (ready || !known || preview !== null) return;
                                            openSendPreview([entry.recipeId!], entry.recipeName ?? "this recipe");
                                          }}
                                          disabled={ready || !known || preview !== null}
                                          className={cn(
                                            "inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors",
                                            ready
                                              ? "bg-green-100 text-green-700 cursor-default"
                                              : known
                                                ? "bg-amber-100 text-amber-700 hover:bg-amber-200 cursor-pointer"
                                                : "bg-zinc-100 text-zinc-500 cursor-default",
                                          )}
                                          title={
                                            ready
                                              ? "All ingredients on hand"
                                              : known
                                                ? "Preview missing ingredients before sending to groceries"
                                                : undefined
                                          }
                                        >
                                          {ready
                                            ? "Cookable now"
                                            : known
                                              ? `Missing ${slotMissing}`
                                              : "Checking…"}
                                        </button>
                                      </div>
                                      <div className="mt-1 flex flex-wrap gap-1">
                                        <button
                                          onClick={() => openSendPreview([entry.recipeId!], entry.recipeName ?? "this recipe")}
                                          disabled={ready || preview !== null}
                                          className="flex items-center gap-1 rounded bg-green-100 px-1.5 py-0.5 text-[10px] font-semibold text-green-700 hover:bg-green-200 disabled:opacity-40"
                                          title="Preview missing ingredients before sending to groceries"
                                        >
                                          <ShoppingCart className="h-2.5 w-2.5" />
                                          List
                                        </button>
                                        <button
                                          onClick={() => openSendPreview([entry.recipeId!], entry.recipeName ?? "this recipe", "doordash")}
                                          disabled={ready || preview !== null}
                                          className="flex items-center gap-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-200 disabled:opacity-40"
                                          title="Preview missing ingredients before creating a DoorDash draft"
                                        >
                                          <Truck className="h-2.5 w-2.5" />
                                          Order
                                        </button>
                                      </div>
                                    </>
                                  );
                                })()}
                              </div>
                            ) : (
                              <AddEntryCell date={ds} mealType={mt} planId={selectedPlanId} onAdd={(d, m) => setAddEntryTarget({ date: d, mealType: m })} />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        {activeTab === "preferences" && (
          <div className="px-6 py-6">
            <div className="mx-auto max-w-2xl space-y-4">
              <div className="rounded-xl border border-zinc-200 bg-white">
                <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
                  <div>
                    <h2 className="text-sm font-semibold text-zinc-800">Dietary preferences & allergies</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">Used by AI meal suggestions to filter appropriate options</p>
                  </div>
                  <button
                    onClick={() => setShowAddPref(true)}
                    className="flex items-center gap-1 text-xs text-orange-600 hover:text-orange-800 font-medium transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
                {showAddPref && (
                  <div className="p-4 border-b border-zinc-100">
                    <AddPreferenceForm onClose={() => setShowAddPref(false)} />
                  </div>
                )}
                {prefsLoading ? (
                  <LoadingState label="Loading preferences…" className="py-8" />
                ) : prefsError ? (
                  <ErrorState message="Failed to load preferences." onRetry={() => void refetchPrefs()} />
                ) : prefs.length === 0 && !showAddPref ? (
                  <EmptyState
                    icon={<Tag className="h-5 w-5 text-zinc-400" />}
                    title="No preferences yet"
                    description="Add dietary preferences, dislikes, and allergies to personalize meal suggestions."
                    action={
                      <button
                        onClick={() => setShowAddPref(true)}
                        className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-4 py-2 text-sm font-medium text-white hover:bg-orange-600 transition-colors"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add preference
                      </button>
                    }
                    className="py-10"
                  />
                ) : (
                  <div className="flex flex-wrap gap-2 p-5">
                    {prefs.map((p) => <PreferenceBadge key={p.id} pref={p} />)}
                  </div>
                )}
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" />
                <div>
                  <p className="font-medium">How preferences work</p>
                  <p className="text-xs mt-1 text-amber-700">These are factored in by the AI meal suggestion engine. Allergies are treated as hard filters; dislikes and preferences as soft guidance.</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bulk select modal */}
      {bulkTarget && (
        <BulkSelectModal
          target={bulkTarget}
          candidates={weekCandidates}
          pending={bulkTarget === "groceries" ? bulkPushPending : bulkPushDoordashPending}
          onClose={() => setBulkTarget(null)}
          onConfirm={async (ids) => {
            if (bulkTarget === "groceries") {
              await handleSendWeekMissing(ids);
            } else {
              void openSendPreview(ids, "this week", "doordash");
            }
            setBulkTarget(null);
          }}
        />
      )}

      {/* Add entry modal */}
      {addEntryTarget && selectedPlanId && (
        <AddEntryModal
          {...addEntryTarget}
          planId={selectedPlanId}
          recipes={recipes}
          recipesLoading={recipesQuery.isLoading}
          onClose={() => setAddEntryTarget(null)}
          onDone={async () => {
            setAddEntryTarget(null);
            await qc.invalidateQueries({ queryKey: getGetMealPlanQueryKey(selectedPlanId) });
          }}
        />
      )}

      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <div>
                <h3 className="text-sm font-semibold text-zinc-900">
                  Review missing ingredients — {preview.scopeLabel}
                </h3>
                <p className="text-xs text-zinc-500">
                  {preview.destination === "doordash"
                    ? "Uncheck anything you already have. Only checked items will be put in the DoorDash draft."
                    : "Uncheck anything you already have. Only checked items will be added to your grocery list."}
                </p>
              </div>
              <button
                onClick={() => setPreview(null)}
                disabled={preview.submitting}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 disabled:opacity-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-3">
              {preview.loading ? (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Checking what's missing…
                </div>
              ) : preview.recipes.length === 0 ? (
                <p className="py-6 text-center text-sm text-zinc-500">
                  {preview.failedCount > 0
                    ? "Could not load missing ingredients. Try again."
                    : "No recipes to check."}
                </p>
              ) : (
                <div className="space-y-4">
                  {preview.recipes.map((r) => {
                    if (r.missing.length === 0) {
                      return (
                        <div key={r.recipeId} className="rounded-lg border border-green-200 bg-green-50 px-3 py-2">
                          <p className="text-sm font-medium text-green-900">{r.recipeName}</p>
                          <p className="text-xs text-green-700">Ready to cook — nothing missing.</p>
                        </div>
                      );
                    }
                    const allChecked = r.missing.every((m) =>
                      preview.selected.has(selectionKey(r.recipeId, m.name)),
                    );
                    return (
                      <div key={r.recipeId} className="rounded-lg border border-zinc-200">
                        <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2">
                          <p className="text-sm font-semibold text-zinc-900">{r.recipeName}</p>
                          <button
                            onClick={() => toggleAllForRecipe(r.recipeId, r.missing, !allChecked)}
                            className="text-[11px] font-medium text-orange-600 hover:underline"
                          >
                            {allChecked ? "Uncheck all" : "Check all"}
                          </button>
                        </div>
                        <ul className="divide-y divide-zinc-100">
                          {r.missing.map((m) => {
                            const k = selectionKey(r.recipeId, m.name);
                            const checked = preview.selected.has(k);
                            const staple = isStaple(m.name);
                            return (
                              <li key={k}>
                                <label className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-zinc-50">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => togglePreviewItem(r.recipeId, m.name)}
                                    className="h-4 w-4 rounded border-zinc-300 text-orange-500 focus:ring-orange-400"
                                  />
                                  <span className="flex-1 text-sm text-zinc-800">
                                    {m.name}
                                    {staple ? (
                                      <span
                                        className="ml-2 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                                        title="Learned from previous previews. Manage on the Memory page."
                                      >
                                        you usually have this
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="text-xs text-zinc-500">
                                    {m.quantity}
                                    {m.unit ? ` ${m.unit}` : ""}
                                    {m.inPantry && m.pantryQuantity != null
                                      ? ` · pantry has ${m.pantryQuantity}`
                                      : ""}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}
                  {preview.failedCount > 0 && (
                    <p className="text-xs text-amber-600">
                      Could not load missing ingredients for {preview.failedCount} recipe
                      {preview.failedCount === 1 ? "" : "s"}.
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50 px-5 py-3">
              <p className="text-xs text-zinc-500">
                {preview.selected.size} item{preview.selected.size === 1 ? "" : "s"} selected
              </p>
              <div className="flex gap-2">
                <button
                  onClick={() => setPreview(null)}
                  disabled={preview.submitting}
                  className="rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void confirmPreviewSend()}
                  disabled={preview.loading || preview.submitting || preview.selected.size === 0}
                  className="flex items-center gap-1.5 rounded-lg bg-green-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                >
                  {preview.submitting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3" />
                  )}
                  {preview.submitting
                    ? "Sending…"
                    : preview.destination === "doordash"
                    ? `Send ${preview.selected.size} to DoorDash`
                    : `Send ${preview.selected.size} to groceries`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
