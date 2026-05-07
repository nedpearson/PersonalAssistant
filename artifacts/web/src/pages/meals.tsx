import { useState } from "react";
import {
  UtensilsCrossed,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Tag,
  AlertCircle,
  ShoppingCart,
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
  usePushMissingToGroceriesBulk,
  usePushMissingToDoordashBulk,
  getListMealPlansQueryKey,
  getGetMealPlanQueryKey,
  getListMealPreferencesQueryKey,
  getListGroceryItemsQueryKey,
} from "@workspace/api-client-react";
import type { MealPlanItem, MealPlanEntryItem, MealPreferenceItem } from "@workspace/api-client-react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

const MEAL_TYPES = ["breakfast", "lunch", "dinner", "snack"] as const;
type MealType = (typeof MEAL_TYPES)[number];

const MEAL_COLORS: Record<MealType, string> = {
  breakfast: "bg-amber-50 text-amber-700 border-amber-200",
  lunch: "bg-emerald-50 text-emerald-700 border-emerald-200",
  dinner: "bg-indigo-50 text-indigo-700 border-indigo-200",
  snack: "bg-rose-50 text-rose-700 border-rose-200",
};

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
  onClose,
  onDone,
}: {
  date: string;
  mealType: MealType;
  planId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { toast } = useToast();
  const { mutateAsync, isPending } = useCreateMealPlanEntry();
  const [recipeName, setRecipeName] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await mutateAsync({ id: planId, data: { scheduledDate: date, mealType, servings: 1, notes: recipeName.trim() || undefined } });
      onDone();
    } catch {
      toast({ title: "Failed to add entry", variant: "destructive" });
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <form onSubmit={handleSubmit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div>
          <h3 className="text-base font-semibold text-zinc-900">Add meal</h3>
          <p className="text-xs text-zinc-500 mt-1">{format(parseISO(date), "EEEE, MMM d")} · {mealType}</p>
        </div>
        <input
          autoFocus
          value={recipeName}
          onChange={(e) => setRecipeName(e.target.value)}
          placeholder="Meal or recipe name (optional)"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-400 focus:ring-2 focus:ring-orange-100"
        />
        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            disabled={isPending}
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

export default function MealsPage() {
  const { toast } = useToast();
  const qc = useQueryClient();

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date(), { weekStartsOn: 1 }));
  const [addEntryTarget, setAddEntryTarget] = useState<{ date: string; mealType: MealType } | null>(null);
  const [showAddPref, setShowAddPref] = useState(false);
  const [activeTab, setActiveTab] = useState<"planner" | "preferences">("planner");

  const { data: plansData, isLoading: plansLoading, error: plansError, refetch: refetchPlans } = useListMealPlans();
  const { data: planDetail, isLoading: detailLoading } = useGetMealPlan(selectedPlanId ?? "", {
    query: { enabled: !!selectedPlanId, queryKey: getGetMealPlanQueryKey(selectedPlanId ?? "") },
  });
  const { data: prefsData, isLoading: prefsLoading, error: prefsError, refetch: refetchPrefs } = useListMealPreferences();
  const { mutateAsync: createPlan, isPending: creatingPlan } = useCreateMealPlan();
  const { mutateAsync: deletePlanEntry } = useDeleteMealPlanEntry();
  const { mutateAsync: bulkPush, isPending: bulkPushPending } = usePushMissingToGroceriesBulk();
  const { mutateAsync: bulkPushDoordash, isPending: bulkPushDoordashPending } = usePushMissingToDoordashBulk();

  const plans = plansData?.plans ?? [];
  const entries = planDetail?.entries ?? [];
  const prefs = prefsData?.preferences ?? [];
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = format(new Date(), "yyyy-MM-dd");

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

  async function handleSendWeekMissing() {
    if (!selectedPlanId) return;
    const weekDates = new Set(days.map((d) => format(d, "yyyy-MM-dd")));
    const recipeIds = Array.from(
      new Set(
        entries
          .filter((e) => weekDates.has(e.scheduledDate) && !!e.recipeId)
          .map((e) => e.recipeId as string),
      ),
    );
    if (recipeIds.length === 0) {
      toast({ title: "No planned recipes this week" });
      return;
    }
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

  async function handleOrderWeekDoordash() {
    if (!selectedPlanId) return;
    const weekDates = new Set(days.map((d) => format(d, "yyyy-MM-dd")));
    const recipeIds = Array.from(
      new Set(
        entries
          .filter((e) => weekDates.has(e.scheduledDate) && !!e.recipeId)
          .map((e) => e.recipeId as string),
      ),
    );
    if (recipeIds.length === 0) {
      toast({ title: "No planned recipes this week" });
      return;
    }
    try {
      const res = await bulkPushDoordash({ data: { recipeIds } });
      await qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
      const recipeCount = res.results.filter((r) => r.status === "added").length;
      if (res.status === "nothing_missing" || res.itemCount === 0) {
        toast({ title: "Nothing missing — you can cook all of them now" });
        return;
      }
      toast({
        title: `DoorDash draft ready (${res.itemCount} item${res.itemCount === 1 ? "" : "s"})`,
        description: `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}${res.storeName ? ` · ${res.storeName}` : ""}.`,
      });
      if (res.deepLinkUrl) {
        window.open(res.deepLinkUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      toast({ title: "Failed to order week's missing on DoorDash", variant: "destructive" });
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
        <div className="flex items-center gap-2">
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
                    <button
                      onClick={() => void handleSendWeekMissing()}
                      disabled={bulkPushPending}
                      className="ml-2 flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-700 hover:bg-orange-100 disabled:opacity-50 transition-colors"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {bulkPushPending ? "Sending…" : "Send week's missing"}
                    </button>
                    <button
                      onClick={() => void handleOrderWeekDoordash()}
                      disabled={bulkPushDoordashPending}
                      className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50 transition-colors"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      {bulkPushDoordashPending ? "Ordering…" : "Order week's missing on DoorDash"}
                    </button>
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
                <div className="min-w-[700px]">
                  {/* Day headers */}
                  <div className="grid border-b border-zinc-100 bg-zinc-50" style={{ gridTemplateColumns: "72px repeat(7, 1fr)" }}>
                    <div className="border-r border-zinc-100 p-3" />
                    {days.map((day) => {
                      const ds = format(day, "yyyy-MM-dd");
                      return (
                        <div
                          key={ds}
                          className={cn("border-r border-zinc-100 p-3 text-center last:border-r-0", ds === today && "bg-orange-50")}
                        >
                          <p className="text-xs font-medium text-zinc-500">{format(day, "EEE")}</p>
                          <p className={cn("text-sm font-semibold", ds === today ? "text-orange-600" : "text-zinc-800")}>
                            {format(day, "d")}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Meal rows */}
                  {MEAL_TYPES.map((mt) => (
                    <div
                      key={mt}
                      className="grid border-b border-zinc-100 last:border-0"
                      style={{ gridTemplateColumns: "72px repeat(7, 1fr)" }}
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
                              <EntryCell entry={entry} planId={selectedPlanId} onDelete={() => handleDeleteEntry(entry.id)} />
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

      {/* Add entry modal */}
      {addEntryTarget && selectedPlanId && (
        <AddEntryModal
          {...addEntryTarget}
          planId={selectedPlanId}
          onClose={() => setAddEntryTarget(null)}
          onDone={async () => {
            setAddEntryTarget(null);
            await qc.invalidateQueries({ queryKey: getGetMealPlanQueryKey(selectedPlanId) });
          }}
        />
      )}
    </div>
  );
}
