import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Alert,
  Linking,
} from "react-native";
import { useEffect, useMemo, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import {
  useListMealPlans,
  useGetMealPlan,
  useCreateMealPlan,
  useCreateMealPlanEntry,
  useDeleteMealPlanEntry,
  useListRecipes,
  useFindCookableRecipes,
  useGetMissingCountsForRecipes,
  useSuggestMeals,
  usePushMissingToGroceries,
  usePushMissingToGroceriesBulk,
  usePushMissingToDoordashBulk,
  getListMealPlansQueryKey,
  getGetMealPlanQueryKey,
  getListRecipesQueryKey,
  getListGroceryItemsQueryKey,
  getMissingIngredients,
  useListPantryStaples,
  useAddPantryStaple,
  useListLearnedPreferences,
  useCreateLearnedPreference,
  getListPantryStaplesQueryKey,
  getListLearnedPreferencesQueryKey,
} from "@workspace/api-client-react";
import type {
  MealPlanEntryItem,
  MealPlanItem,
  MissingIngredient,
  Recipe,
  CreateMealPlanEntryRequestMealType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

const SUGGESTED_STAPLES = [
  "Salt",
  "Pepper",
  "Olive oil",
  "Sugar",
  "Flour",
  "Butter",
  "Water",
] as const;

const STAPLES_DISMISS_CATEGORY = "ui";

function formatSkippedStaples(names: string[], total: number): string {
  if (names.length === 0) return `${total} you usually have`;
  const head = names.slice(0, 3);
  const remaining = total - head.length;
  if (remaining <= 0) return head.join(", ");
  return `${head.join(", ")} and ${remaining} more`;
}

function openMemoryPage() {
  const apiBase =
    process.env.EXPO_PUBLIC_API_URL ||
    (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : "");
  const webBase = apiBase.replace(/\/api\/?$/, "").replace(/\/$/, "");
  const url = webBase ? `${webBase}/settings/memory` : "https://lifeflow.ai/settings/memory";
  Linking.openURL(url).catch(() => {
    Alert.alert(
      "Memory page",
      "Open LifeFlow on the web and go to Settings → Memory to manage learned pantry staples.",
    );
  });
}

const STAPLES_DISMISS_KEY = "staples_suggestions_dismissed";
const STAPLES_DISMISS_PARAMS = { category: STAPLES_DISMISS_CATEGORY };
const STAPLES_DISMISS_QUERY_KEY = getListLearnedPreferencesQueryKey(
  STAPLES_DISMISS_PARAMS,
);

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEAL_TYPES = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
] as const;

function startOfWeekMonday(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  const day = r.getDay();
  const diff = (day + 6) % 7;
  r.setDate(r.getDate() - diff);
  return r;
}
function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(d: Date, n: number): Date {
  const r = new Date(d);
  r.setDate(r.getDate() + n);
  return r;
}

function entryLabel(e: MealPlanEntryItem | undefined): string {
  if (!e) return "—";
  if (e.recipeName) return e.recipeName;
  if (e.notes) {
    const m = e.notes.match(/^label:\s*(.+)$/m);
    if (m) return m[1]!.trim();
  }
  return "Planned";
}

function StaplesCard() {
  const colors = useColors();
  const qc = useQueryClient();
  const staplesQuery = useListPantryStaples({
    query: { queryKey: getListPantryStaplesQueryKey() },
  });
  const addStaple = useAddPantryStaple();
  const staples = staplesQuery.data?.staples ?? [];

  const learnedQ = useListLearnedPreferences(STAPLES_DISMISS_PARAMS, {
    query: { queryKey: STAPLES_DISMISS_QUERY_KEY },
  });
  const dismissed = useMemo(
    () =>
      (learnedQ.data?.items ?? []).some(
        (p) => p.key === STAPLES_DISMISS_KEY && p.value?.value === true,
      ),
    [learnedQ.data],
  );
  const dismissReady = !learnedQ.isLoading;
  const setDismissedFlag = useCreateLearnedPreference();
  const [pending, setPending] = useState<string | null>(null);

  const stapleNameSet = useMemo(
    () => new Set(staples.map((s) => s.name.toLowerCase().trim())),
    [staples],
  );
  const visibleSuggestions = useMemo(
    () =>
      SUGGESTED_STAPLES.filter(
        (label) => !stapleNameSet.has(label.toLowerCase().trim()),
      ),
    [stapleNameSet],
  );

  const show =
    !staplesQuery.isLoading &&
    dismissReady &&
    !dismissed &&
    staples.length === 0 &&
    visibleSuggestions.length > 0;

  if (!show) return null;

  function dismiss() {
    setDismissedFlag.mutate(
      {
        data: {
          category: STAPLES_DISMISS_CATEGORY,
          key: STAPLES_DISMISS_KEY,
          value: true,
          label: "Dismissed staple-suggestion chips",
        },
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: STAPLES_DISMISS_QUERY_KEY });
        },
      },
    );
  }

  function handleAdd(label: string) {
    if (pending) return;
    setPending(label);
    addStaple.mutate(
      { data: { name: label, source: "mobile" } },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
          setPending(null);
        },
        onError: () => {
          setPending(null);
          Alert.alert("Couldn't add staple", "Please try again.");
        },
      },
    );
  }

  return (
    <View style={[styles.headerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.headerRow}>
        <View style={[styles.iconBox, { backgroundColor: "#f59e0b18" }]}>
          <Feather name="star" size={16} color="#f59e0b" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.foreground, fontSize: 14 }]}>
            Quick add common staples
          </Text>
          <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
            Meal previews skip these so you aren't asked about them.
          </Text>
        </View>
        <Pressable onPress={dismiss} hitSlop={8}>
          <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Dismiss</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
        {visibleSuggestions.map((label) => {
          const isPending = pending === label;
          return (
            <Pressable
              key={label}
              onPress={() => handleAdd(label)}
              disabled={!!pending}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                backgroundColor: "#fef3c7",
                borderColor: "#fcd34d",
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 5,
                opacity: pending && !isPending ? 0.5 : 1,
              }}
            >
              <Feather name="plus" size={11} color="#92400e" />
              <Text style={{ color: "#92400e", fontSize: 12, fontFamily: "Inter_500Medium" }}>
                {isPending ? "Adding…" : label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function MealsScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeekMonday(new Date()));
  const weekStartStr = toIsoDate(weekStart);
  const days = useMemo(() => DAYS.map((label, i) => ({ label, date: addDays(weekStart, i) })), [weekStart]);

  const plansQuery = useListMealPlans({ query: { queryKey: getListMealPlansQueryKey() } });
  const plans: MealPlanItem[] = plansQuery.data?.plans ?? [];
  const currentPlan = plans.find((p) => p.weekStart === weekStartStr) ?? null;

  const planDetailQuery = useGetMealPlan(currentPlan?.id ?? "", {
    query: { enabled: !!currentPlan, queryKey: getGetMealPlanQueryKey(currentPlan?.id ?? "") },
  });
  const entries: MealPlanEntryItem[] = planDetailQuery.data?.entries ?? [];

  const entryByKey = useMemo(() => {
    const m = new Map<string, MealPlanEntryItem>();
    for (const e of entries) m.set(`${e.scheduledDate}|${e.mealType}`, e);
    return m;
  }, [entries]);

  const recipesQuery = useListRecipes(undefined, { query: { queryKey: getListRecipesQueryKey() } });
  const recipes: Recipe[] = (recipesQuery.data?.recipes ?? []) as Recipe[];

  const cookable = useFindCookableRecipes();
  const missingCounts = useGetMissingCountsForRecipes();
  const weekRecipeIdList = useMemo(
    () => Array.from(new Set(entries.filter((e) => e.recipeId).map((e) => e.recipeId!))).sort(),
    [entries],
  );
  const plannedRecipeIdsKey = weekRecipeIdList.join(",");
  useEffect(() => {
    // Keep `cookable` running so the recipe picker can flag "Cookable now" by name.
    cookable.mutate({ data: {} });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr, plannedRecipeIdsKey]);
  useEffect(() => {
    if (weekRecipeIdList.length === 0) return;
    missingCounts.mutate({ data: { recipeIds: weekRecipeIdList } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStartStr, plannedRecipeIdsKey]);
  function refreshMissingCounts() {
    if (weekRecipeIdList.length === 0) return;
    missingCounts.mutate({ data: { recipeIds: weekRecipeIdList } });
  }
  const cookableNames = new Set<string>(
    (cookable.data?.cookableNow ?? []).map((r: { name: string }) => r.name),
  );
  const missingByRecipeId = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of missingCounts.data?.counts ?? []) m.set(r.recipeId, r.missingCount);
    return m;
  }, [missingCounts.data]);

  const invalidatePlan = () => {
    void qc.invalidateQueries({ queryKey: getListMealPlansQueryKey() });
    if (currentPlan) void qc.invalidateQueries({ queryKey: getGetMealPlanQueryKey(currentPlan.id) });
  };

  const createPlan = useCreateMealPlan({
    mutation: { onSuccess: () => void qc.invalidateQueries({ queryKey: getListMealPlansQueryKey() }) },
  });

  const addEntry = useCreateMealPlanEntry({
    mutation: { onSuccess: invalidatePlan, onError: () => Alert.alert("Error", "Failed to save meal.") },
  });
  const remove = useDeleteMealPlanEntry({
    mutation: { onSuccess: invalidatePlan, onError: () => Alert.alert("Error", "Failed to clear meal.") },
  });

  async function ensurePlan(): Promise<string | null> {
    if (currentPlan) return currentPlan.id;
    try {
      const res = await createPlan.mutateAsync({ data: { name: `Week of ${weekStartStr}`, weekStart: weekStartStr } });
      return res.plan?.id ?? null;
    } catch {
      Alert.alert("Error", "Could not create meal plan.");
      return null;
    }
  }

  const suggest = useSuggestMeals({
    mutation: {
      onSuccess: async (res) => {
        const cooks = res.suggestions?.cook ?? [];
        if (!cooks.length) {
          Alert.alert("No suggestions", res.spokenReply || "Add a few recipes first.");
          return;
        }
        const planId = await ensurePlan();
        if (!planId) return;
        const slots = days.map((d) => toIsoDate(d.date));
        const existingDinners = new Set(
          entries.filter((e: MealPlanEntryItem) => e.mealType === "dinner").map((e: MealPlanEntryItem) => e.scheduledDate),
        );
        const open = slots.filter((s) => !existingDinners.has(s));
        const toFill = Math.min(open.length, cooks.length);
        for (let i = 0; i < toFill; i++) {
          const c = cooks[i]!;
          await addEntry.mutateAsync({
            id: planId,
            data: {
              scheduledDate: open[i]!,
              mealType: "dinner" as CreateMealPlanEntryRequestMealType,
              recipeId: c.recipeId ?? undefined,
              servings: 1,
            },
          });
        }
        Alert.alert(
          "Meals planned",
          toFill > 0
            ? `Added ${toFill} dinner${toFill === 1 ? "" : "s"} to this week.\n\n${res.spokenReply || ""}`.trim()
            : res.spokenReply || "Your dinners are already planned for this week.",
        );
      },
      onError: () => Alert.alert("Error", "Could not get meal suggestions."),
    },
  });

  const bulkPushDoordash = usePushMissingToDoordashBulk();
  const bulkPushMissing = usePushMissingToGroceriesBulk({
    mutation: {
      onSuccess: (res) => {
        void qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        const recipeCount = (res.results ?? []).filter((r) => r.status !== "not_found").length;
        const total = res.totalAdded ?? 0;
        Alert.alert(
          total > 0
            ? `Added ${total} item${total === 1 ? "" : "s"} to your list`
            : "Nothing missing — you can cook all of them now",
          total > 0 ? `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}.` : "",
        );
      },
      onError: () => Alert.alert("Error", "Could not send week's missing to groceries."),
    },
  });
  const pushMissing = usePushMissingToGroceries();

  const [picker, setPicker] = useState<{ date: string; mealType: string } | null>(null);
  const [search, setSearch] = useState("");
  const [bulkTarget, setBulkTarget] = useState<"groceries" | "doordash" | null>(null);
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());

  const weekCandidates = useMemo(() => {
    const weekDates = new Set(days.map((d) => toIsoDate(d.date)));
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
  }, [entries, days]);

  function openBulk(target: "groceries" | "doordash") {
    if (weekCandidates.length === 0) {
      Alert.alert("No planned recipes", "Add a recipe to a slot this week first.");
      return;
    }
    setBulkSelected(new Set(weekCandidates.map((c) => c.recipeId)));
    setBulkTarget(target);
  }

  async function confirmBulk() {
    const ids = Array.from(bulkSelected);
    if (ids.length === 0) return;
    const target = bulkTarget;
    setBulkTarget(null);
    if (target === "groceries") {
      bulkPushMissing.mutate({ data: { recipeIds: ids } });
      return;
    }
    if (target === "doordash") {
      try {
        // No `onlyNames` here, so server may silently drop learned pantry
        // staples; surface that in the result Alert as a "you usually have
        // this" hint so the learning isn't invisible.
        const res = await bulkPushDoordash.mutateAsync({ data: { recipeIds: ids } });
        const skipped = res.skippedStapleCount ?? 0;
        const skippedNames = res.skippedStapleNames ?? [];
        if (res.status === "nothing_missing" || res.itemCount === 0) {
          if (skipped > 0) {
            Alert.alert(
              "Nothing to order",
              `Skipped ${formatSkippedStaples(skippedNames, skipped)}.`,
              [
                { text: "Manage", onPress: openMemoryPage },
                { text: "OK", style: "cancel" },
              ],
            );
          } else {
            Alert.alert("Nothing to order", "You already have everything for this week.");
          }
          return;
        }
        const recipeCount = (res.results ?? []).filter((r) => r.status === "added").length;
        const stapleHint = skipped > 0
          ? `\nSkipped ${formatSkippedStaples(skippedNames, skipped)}.`
          : "";
        Alert.alert(
          `DoorDash draft ready (${res.itemCount} item${res.itemCount === 1 ? "" : "s"})`,
          `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}${res.storeName ? ` at ${res.storeName}` : ""}.${stapleHint}`,
          skipped > 0
            ? [
                { text: "Manage", onPress: openMemoryPage },
                { text: "OK", style: "cancel" },
              ]
            : undefined,
        );
        if (res.deepLinkUrl) void Linking.openURL(res.deepLinkUrl);
      } catch {
        Alert.alert("Error", "Could not create DoorDash draft.");
      }
    }
  }
  const filteredRecipes = recipes.filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()));

  // ----- Send-missing preview state (mirror of web) -----
  type PreviewRecipe = { recipeId: string; recipeName: string; missing: MissingIngredient[] };
  type PreviewDestination = "groceries" | "doordash";
  const [preview, setPreview] = useState<{
    scopeLabel: string;
    destination: PreviewDestination;
    loading: boolean;
    submitting: boolean;
    recipes: PreviewRecipe[];
    failedCount: number;
    selected: Set<string>;
  } | null>(null);

  function normalizeIngredient(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  }

  function selectionKey(recipeId: string, name: string): string {
    return `${recipeId}::${normalizeIngredient(name)}`;
  }

  // Learned "pantry staples" — items the user previously unchecked. We
  // pre-uncheck them on subsequent previews and show a hint badge.
  const stapleNamesQuery = useListPantryStaples();
  const stapleNameSet = useMemo(() => {
    const set = new Set<string>();
    for (const s of stapleNamesQuery.data?.staples ?? []) {
      set.add(normalizeIngredient(s.name));
    }
    return set;
  }, [stapleNamesQuery.data]);
  function isStaple(name: string): boolean {
    return stapleNameSet.has(normalizeIngredient(name));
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

  async function openSendPreview(
    recipeIds: string[],
    scopeLabel: string,
    destination: PreviewDestination = "groceries",
  ) {
    const ids = Array.from(new Set(recipeIds));
    if (ids.length === 0) {
      Alert.alert("Nothing planned", `No recipes planned for ${scopeLabel}.`);
      return;
    }
    setPreview({ scopeLabel, destination, loading: true, submitting: false, recipes: [], failedCount: 0, selected: new Set() });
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
      const k = selectionKey(recipeId, name);
      if (next.has(k)) next.delete(k); else next.add(k);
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
      const recipeIds = preview.recipes.map((r) => r.recipeId);
      const onlyNames: string[] = [];
      for (const r of preview.recipes) {
        for (const m of r.missing) {
          if (preview.selected.has(selectionKey(r.recipeId, m.name))) onlyNames.push(m.name);
        }
      }
      if (onlyNames.length === 0) {
        // Still call the API with an empty allow-list so the server can learn
        // every unchecked item as a "you usually have this" staple, then bail.
        try {
          await bulkPushDoordash.mutateAsync({
            data: { recipeIds, onlyNames, recordSkippedAsStaples: true },
          });
          await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
        } catch {
          // Learning is best-effort — never block the UX.
        }
        setPreview(null);
        Alert.alert("Nothing selected", "No items were checked.");
        return;
      }
      try {
        const res = await bulkPushDoordash.mutateAsync({
          data: { recipeIds, onlyNames, recordSkippedAsStaples: true },
        });
        await qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
        refreshMissingCounts();
        setPreview(null);
        if (res.status === "nothing_missing" || res.itemCount === 0) {
          Alert.alert("Nothing missing", "You can cook all of them now.");
          return;
        }
        const recipeCount = (res.results ?? []).filter((r) => r.status === "added").length;
        const skipped = res.skippedStapleCount ?? 0;
        const skippedNames = res.skippedStapleNames ?? [];
        const stapleHint = skipped > 0
          ? `\nSkipped ${formatSkippedStaples(skippedNames, skipped)}.`
          : "";
        Alert.alert(
          `DoorDash draft ready (${res.itemCount} item${res.itemCount === 1 ? "" : "s"})`,
          `Across ${recipeCount} recipe${recipeCount === 1 ? "" : "s"}${res.storeName ? ` at ${res.storeName}` : ""}.${stapleHint}`,
          skipped > 0
            ? [
                { text: "Manage", onPress: openMemoryPage },
                { text: "OK", style: "cancel" },
              ]
            : undefined,
        );
        if (res.deepLinkUrl) {
          void Linking.openURL(res.deepLinkUrl);
        }
      } catch {
        setPreview(null);
        Alert.alert("Error", "Could not create DoorDash draft.");
      }
      return;
    }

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
      // Always send — empty `onlyNames` still lets the server learn staples
      // from the unchecked items. The empty-allow-list path returns
      // nothing_missing and adds 0 grocery rows.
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
      Alert.alert("Error", "Could not send missing ingredients.");
      return;
    }
    const parts: string[] = [];
    if (added) parts.push(`Added ${added} item${added === 1 ? "" : "s"} to your grocery list`);
    if (alreadyCookable) parts.push(`${alreadyCookable} already on your list`);
    if (failed) parts.push(`${failed} failed`);
    if (totalSkippedStaples > 0) {
      parts.push(`Skipped ${formatSkippedStaples(skippedStapleNames, totalSkippedStaples)}.`);
    }
    Alert.alert(
      added > 0 ? `Sent missing for ${preview.scopeLabel}` : "Nothing added",
      parts.join("\n") || "No items were selected.",
      totalSkippedStaples > 0
        ? [
            { text: "Manage", onPress: openMemoryPage },
            { text: "OK", style: "cancel" },
          ]
        : undefined,
    );
  }

  async function handlePick(recipe: Recipe | null, label?: string) {
    if (!picker) return;
    const planId = await ensurePlan();
    if (!planId) return;
    addEntry.mutate({
      id: planId,
      data: {
        scheduledDate: picker.date,
        mealType: picker.mealType as CreateMealPlanEntryRequestMealType,
        recipeId: recipe?.id ?? undefined,
        notes: !recipe && label ? `label: ${label}` : undefined,
        servings: recipe?.servings ?? 1,
      },
    });
    setPicker(null);
    setSearch("");
  }

  const isLoading = plansQuery.isLoading || (!!currentPlan && planDetailQuery.isLoading);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Header */}
      <View style={[styles.headerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={[styles.iconBox, { backgroundColor: "#f9731618" }]}>
            <Feather name="coffee" size={18} color="#f97316" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]}>Meal Planner</Text>
            <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
              Tap any slot to plan a meal from your recipes
            </Text>
          </View>
        </View>
      </View>

      {/* First-use suggested staples */}
      <StaplesCard />

      {/* Suggest meals */}
      <TouchableOpacity
        onPress={() => suggest.mutate({ data: { text: "Suggest meals for this week" } })}
        disabled={suggest.isPending}
        style={[styles.suggestBtn, { borderColor: "#f97316" }]}
      >
        <Feather name="zap" size={14} color="#f97316" />
        <Text style={styles.suggestBtnText}>{suggest.isPending ? "Thinking…" : "Suggest meals for this week"}</Text>
      </TouchableOpacity>

      {/* Preview week's missing */}
      <TouchableOpacity
        onPress={() => openSendPreview(plannedRecipeIdsForWeek(), "this week")}
        disabled={preview !== null || plannedRecipeIdsForWeek().length === 0}
        style={[styles.weekMissingBtn, { borderColor: "#16a34a", opacity: plannedRecipeIdsForWeek().length === 0 ? 0.5 : 1 }]}
      >
        <Feather name="shopping-cart" size={14} color="#16a34a" />
        <Text style={styles.weekMissingBtnText}>Preview week's missing</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={() => {
          const weekDates = new Set(days.map((d) => toIsoDate(d.date)));
          const recipeIds = Array.from(
            new Set(
              entries
                .filter((e) => weekDates.has(e.scheduledDate) && !!e.recipeId)
                .map((e) => e.recipeId as string),
            ),
          );
          if (recipeIds.length === 0) {
            Alert.alert("No planned recipes", "Add a recipe to a slot this week first.");
            return;
          }
          void openSendPreview(recipeIds, "this week", "doordash");
        }}
        disabled={preview !== null || bulkPushDoordash.isPending}
        style={[styles.suggestBtn, { borderColor: "#dc2626" }]}
      >
        <Feather name="shopping-bag" size={14} color="#dc2626" />
        <Text style={[styles.suggestBtnText, { color: "#dc2626" }]}>
          {bulkPushDoordash.isPending ? "Ordering…" : "Order week's missing on DoorDash"}
        </Text>
      </TouchableOpacity>
      {/* Week nav */}
      <View style={[styles.weekNav, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Pressable onPress={() => setWeekStart((w) => addDays(w, -7))} style={styles.weekBtn}>
          <Feather name="chevron-left" size={18} color={colors.foreground} />
        </Pressable>
        <Text style={[styles.weekLabel, { color: colors.foreground }]}>
          Week of {weekStart.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </Text>
        <Pressable onPress={() => setWeekStart((w) => addDays(w, 7))} style={styles.weekBtn}>
          <Feather name="chevron-right" size={18} color={colors.foreground} />
        </Pressable>
      </View>

      {isLoading ? (
        <ActivityIndicator style={{ marginTop: 20 }} color={colors.primary} />
      ) : (
        days.map((d) => (
          <View
            key={d.date.toISOString()}
            style={[styles.dayCard, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <View style={styles.dayHeaderRow}>
              <Text style={[styles.dayName, { color: colors.foreground }]}>
                {d.label} · {d.date.getDate()}
              </Text>
              {(() => {
                const dateStr = toIsoDate(d.date);
                const dayRecipeIds = plannedRecipeIdsForDay(dateStr);
                if (dayRecipeIds.length === 0) return null;
                const dayResolved = dayRecipeIds.every((id) => missingByRecipeId.has(id));
                const dayMissing = dayRecipeIds.reduce(
                  (sum, id) => sum + (missingByRecipeId.get(id) ?? 0),
                  0,
                );
                return (
                  <View style={{ flexDirection: "row", gap: 4 }}>
                    <TouchableOpacity
                      onPress={() => openSendPreview(dayRecipeIds, `${d.label} ${d.date.getDate()}`)}
                      disabled={preview !== null}
                      style={styles.dayMissingBtn}
                    >
                      <Feather name="shopping-cart" size={11} color="#16a34a" />
                      <Text style={styles.dayMissingBtnText}>
                        {!dayResolved
                          ? "Checking…"
                          : dayMissing > 0
                            ? `Preview ${dayMissing} missing`
                            : "Ready to cook"}
                      </Text>
                    </TouchableOpacity>
                    {dayResolved && dayMissing > 0 ? (
                      <TouchableOpacity
                        onPress={() => openSendPreview(dayRecipeIds, `${d.label} ${d.date.getDate()}`, "doordash")}
                        disabled={preview !== null}
                        style={[styles.dayMissingBtn, { backgroundColor: "#fee2e2", borderColor: "#fecaca" }]}
                      >
                        <Feather name="truck" size={11} color="#dc2626" />
                        <Text style={[styles.dayMissingBtnText, { color: "#dc2626" }]}>Order</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })()}
            </View>
            <View style={styles.mealSlots}>
              {MEAL_TYPES.map((m) => {
                const entry = entryByKey.get(`${toIsoDate(d.date)}|${m.id}`);
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setPicker({ date: toIsoDate(d.date), mealType: m.id })}
                    onLongPress={() => {
                      if (!entry || !currentPlan) return;
                      Alert.alert("Clear meal?", `${m.label}: ${entryLabel(entry)}`, [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Clear",
                          style: "destructive",
                          onPress: () => remove.mutate({ id: currentPlan.id, entryId: entry.id }),
                        },
                      ]);
                    }}
                    style={[
                      styles.mealSlot,
                      { borderColor: entry ? "#f97316" : colors.border + "80", backgroundColor: entry ? "#f9731612" : "transparent" },
                    ]}
                  >
                    <Text style={[styles.mealType, { color: colors.mutedForeground }]}>{m.label}</Text>
                    <Text
                      style={[styles.mealText, { color: entry ? colors.foreground : colors.mutedForeground }]}
                      numberOfLines={2}
                    >
                      {entryLabel(entry)}
                    </Text>
                    {entry?.recipeId ? (() => {
                      const slotMissing = missingByRecipeId.get(entry.recipeId);
                      const known = slotMissing !== undefined;
                      const ready = known && slotMissing === 0;
                      return (
                        <>
                          <TouchableOpacity
                            onPress={() => {
                              if (ready || !known || preview !== null) return;
                              openSendPreview([entry.recipeId!], entryLabel(entry));
                            }}
                            disabled={ready || !known || preview !== null}
                            style={[
                              styles.missingBadge,
                              ready
                                ? { backgroundColor: "#dcfce7" }
                                : known
                                  ? { backgroundColor: "#fef3c7" }
                                  : { backgroundColor: colors.border + "40" },
                            ]}
                          >
                            <Text
                              style={[
                                styles.missingBadgeText,
                                {
                                  color: ready
                                    ? "#166534"
                                    : known
                                      ? "#92400e"
                                      : colors.mutedForeground,
                                },
                              ]}
                            >
                              {ready ? "Cookable now" : known ? `Missing ${slotMissing}` : "…"}
                            </Text>
                          </TouchableOpacity>
                          <View style={{ flexDirection: "row", gap: 4, marginTop: 4 }}>
                            <TouchableOpacity
                              onPress={() => openSendPreview([entry.recipeId!], entryLabel(entry))}
                              disabled={ready || preview !== null}
                              style={[styles.pushBtn, (ready || preview !== null) && { opacity: 0.4 }]}
                            >
                              <Feather name="shopping-cart" size={10} color="#16a34a" />
                              <Text style={styles.pushBtnText}>List</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => openSendPreview([entry.recipeId!], entryLabel(entry), "doordash")}
                              disabled={ready || preview !== null}
                              style={[styles.pushBtn, { backgroundColor: "#fee2e2" }, (ready || preview !== null) && { opacity: 0.4 }]}
                            >
                              <Feather name="truck" size={10} color="#dc2626" />
                              <Text style={[styles.pushBtnText, { color: "#dc2626" }]}>Order</Text>
                            </TouchableOpacity>
                          </View>
                        </>
                      );
                    })() : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))
      )}

      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Long-press a planned meal to clear it.
      </Text>

      {/* Bulk select modal */}
      <Modal visible={!!bulkTarget} animationType="slide" transparent onRequestClose={() => setBulkTarget(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                {bulkTarget === "groceries" ? "Send to groceries" : "Order on DoorDash"}
              </Text>
              <TouchableOpacity onPress={() => setBulkTarget(null)}>
                <Feather name="x" size={22} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <TouchableOpacity
                onPress={() => {
                  if (bulkSelected.size === weekCandidates.length) setBulkSelected(new Set());
                  else setBulkSelected(new Set(weekCandidates.map((c) => c.recipeId)));
                }}
              >
                <Text style={{ color: "#f97316", fontFamily: "Inter_600SemiBold", fontSize: 12 }}>
                  {bulkSelected.size === weekCandidates.length ? "Clear all" : "Select all"}
                </Text>
              </TouchableOpacity>
              <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>
                {bulkSelected.size} of {weekCandidates.length} selected
              </Text>
            </View>
            <ScrollView style={{ maxHeight: 360 }}>
              {weekCandidates.map((c) => {
                const checked = bulkSelected.has(c.recipeId);
                return (
                  <TouchableOpacity
                    key={`${c.recipeId}-${c.scheduledDate}-${c.mealType}`}
                    onPress={() => {
                      setBulkSelected((prev) => {
                        const next = new Set(prev);
                        if (next.has(c.recipeId)) next.delete(c.recipeId);
                        else next.add(c.recipeId);
                        return next;
                      });
                    }}
                    style={[
                      styles.recipeRow,
                      { borderColor: checked ? "#f97316" : colors.border, backgroundColor: checked ? "#f9731610" : "transparent" },
                    ]}
                  >
                    <Feather
                      name={checked ? "check-square" : "square"}
                      size={18}
                      color={checked ? "#f97316" : colors.mutedForeground}
                    />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={[styles.recipeName, { color: colors.foreground }]} numberOfLines={1}>
                        {c.recipeName}
                      </Text>
                      <Text style={[styles.recipeMeta, { color: colors.mutedForeground }]}>
                        {new Date(c.scheduledDate).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {c.mealType}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity
              onPress={confirmBulk}
              disabled={bulkSelected.size === 0}
              style={{
                marginTop: 12,
                backgroundColor: bulkTarget === "groceries" ? "#16a34a" : "#dc2626",
                opacity: bulkSelected.size === 0 ? 0.5 : 1,
                paddingVertical: 12,
                borderRadius: 10,
                alignItems: "center",
              }}
            >
              <Text style={{ color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 14 }}>
                {bulkTarget === "groceries" ? "Send to groceries" : "Create DoorDash draft"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Recipe picker */}
      <Modal visible={!!picker} animationType="slide" transparent onRequestClose={() => setPicker(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>Choose a recipe</Text>
              <TouchableOpacity onPress={() => setPicker(null)}>
                <Feather name="x" size={22} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <TextInput
              placeholder="Search recipes or type a meal name…"
              placeholderTextColor={colors.mutedForeground}
              value={search}
              onChangeText={setSearch}
              style={[styles.searchInput, { color: colors.foreground, borderColor: colors.border }]}
            />
            <ScrollView style={{ maxHeight: 360 }}>
              {filteredRecipes.length === 0 && search.trim() ? (
                <TouchableOpacity
                  onPress={() => void handlePick(null, search.trim())}
                  style={[styles.recipeRow, { borderColor: colors.border }]}
                >
                  <Feather name="plus-circle" size={18} color="#f97316" />
                  <View style={{ flex: 1, marginLeft: 10 }}>
                    <Text style={[styles.recipeName, { color: colors.foreground }]}>Use "{search.trim()}"</Text>
                    <Text style={[styles.recipeMeta, { color: colors.mutedForeground }]}>Free-text meal</Text>
                  </View>
                </TouchableOpacity>
              ) : null}
              {filteredRecipes.map((r) => {
                const isCookable = cookableNames.has(r.name);
                return (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => void handlePick(r)}
                    style={[styles.recipeRow, { borderColor: colors.border }]}
                  >
                    <Feather name="book" size={16} color="#f97316" />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={[styles.recipeName, { color: colors.foreground }]}>{r.name}</Text>
                      <Text style={[styles.recipeMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {(r.category ?? "Recipe") + (r.servings ? ` · ${r.servings} servings` : "")}
                      </Text>
                    </View>
                    {isCookable ? (
                      <View style={styles.cookableBadge}>
                        <Text style={styles.cookableText}>Cookable now</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
              {recipes.length === 0 && !search.trim() ? (
                <Text style={{ color: colors.mutedForeground, padding: 16, textAlign: "center" }}>
                  No recipes yet. Type a meal name above to plan a custom meal.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Send-missing preview modal */}
      <Modal visible={!!preview} animationType="slide" transparent onRequestClose={() => preview && !preview.submitting && setPreview(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.background, maxHeight: "85%" }]}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                  Review missing — {preview?.scopeLabel ?? ""}
                </Text>
                <Text style={[styles.previewHint, { color: colors.mutedForeground }]}>
                  {preview?.destination === "doordash"
                    ? "Uncheck items you already have. Only checked items go in the DoorDash draft."
                    : "Uncheck items you already have. Only checked items will be added to your grocery list."}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => !preview?.submitting && setPreview(null)}
                disabled={preview?.submitting}
              >
                <Feather name="x" size={22} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            {preview?.loading ? (
              <View style={{ paddingVertical: 30, alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={{ color: colors.mutedForeground, marginTop: 8, fontSize: 12 }}>
                  Checking what's missing…
                </Text>
              </View>
            ) : preview && preview.recipes.length === 0 ? (
              <Text style={{ color: colors.mutedForeground, textAlign: "center", padding: 20 }}>
                {preview.failedCount > 0 ? "Could not load missing ingredients." : "No recipes to check."}
              </Text>
            ) : preview ? (
              <ScrollView style={{ maxHeight: 420 }}>
                {preview.recipes.map((r) => {
                  if (r.missing.length === 0) {
                    return (
                      <View key={r.recipeId} style={[styles.previewRecipeCard, { borderColor: "#86efac", backgroundColor: "#f0fdf4" }]}>
                        <Text style={[styles.previewRecipeName, { color: "#166534" }]}>{r.recipeName}</Text>
                        <Text style={{ fontSize: 11, color: "#15803d", marginTop: 2 }}>Ready to cook — nothing missing.</Text>
                      </View>
                    );
                  }
                  const allChecked = r.missing.every((m) => preview.selected.has(selectionKey(r.recipeId, m.name)));
                  return (
                    <View key={r.recipeId} style={[styles.previewRecipeCard, { borderColor: colors.border }]}>
                      <View style={styles.previewRecipeHeader}>
                        <Text style={[styles.previewRecipeName, { color: colors.foreground }]} numberOfLines={1}>
                          {r.recipeName}
                        </Text>
                        <TouchableOpacity onPress={() => toggleAllForRecipe(r.recipeId, r.missing, !allChecked)}>
                          <Text style={{ color: "#f97316", fontSize: 11, fontFamily: "Inter_600SemiBold" }}>
                            {allChecked ? "Uncheck all" : "Check all"}
                          </Text>
                        </TouchableOpacity>
                      </View>
                      {r.missing.map((m) => {
                        const k = selectionKey(r.recipeId, m.name);
                        const checked = preview.selected.has(k);
                        const staple = isStaple(m.name);
                        return (
                          <TouchableOpacity
                            key={k}
                            onPress={() => togglePreviewItem(r.recipeId, m.name)}
                            style={styles.previewItemRow}
                          >
                            <View style={[styles.previewCheckbox, checked && { backgroundColor: "#16a34a", borderColor: "#16a34a" }]}>
                              {checked ? <Feather name="check" size={12} color="#fff" /> : null}
                            </View>
                            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={[styles.previewItemName, { color: colors.foreground }]} numberOfLines={1}>
                                {m.name}
                              </Text>
                              {staple ? (
                                <View style={{ backgroundColor: "#dcfce7", borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 }}>
                                  <Text style={{ color: "#166534", fontSize: 9, fontFamily: "Inter_600SemiBold" }}>
                                    you usually have this
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={[styles.previewItemMeta, { color: colors.mutedForeground }]}>
                              {m.quantity}{m.unit ? ` ${m.unit}` : ""}
                              {m.inPantry && m.pantryQuantity != null ? ` · pantry: ${m.pantryQuantity}` : ""}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                })}
                {preview.failedCount > 0 ? (
                  <Text style={{ color: "#b45309", fontSize: 11, marginTop: 8 }}>
                    Could not load {preview.failedCount} recipe{preview.failedCount === 1 ? "" : "s"}.
                  </Text>
                ) : null}
              </ScrollView>
            ) : null}
            {preview ? (
              <View style={styles.previewFooter}>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                  {preview.selected.size} item{preview.selected.size === 1 ? "" : "s"} selected
                </Text>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <TouchableOpacity
                    onPress={() => !preview.submitting && setPreview(null)}
                    disabled={preview.submitting}
                    style={[styles.previewBtn, { borderWidth: 1, borderColor: colors.border }]}
                  >
                    <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => void confirmPreviewSend()}
                    disabled={preview.loading || preview.submitting || preview.selected.size === 0}
                    style={[
                      styles.previewBtn,
                      { backgroundColor: "#16a34a", opacity: preview.loading || preview.submitting || preview.selected.size === 0 ? 0.5 : 1 },
                    ]}
                  >
                    {preview.submitting ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
                        Send {preview.selected.size} to {preview.destination === "doordash" ? "DoorDash" : "groceries"}
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  headerCard: { borderWidth: 1, borderRadius: 16, padding: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  headerDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  weekNav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderRadius: 12, padding: 10 },
  weekBtn: { padding: 6 },
  weekLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  dayCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  dayHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  dayName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  mealSlots: { flexDirection: "row", gap: 8 },
  mealSlot: {
    flex: 1, borderWidth: 1, borderRadius: 8, padding: 8, borderStyle: "dashed", alignItems: "center", minHeight: 60, justifyContent: "center",
  },
  mealType: { fontSize: 10, fontFamily: "Inter_500Medium", marginBottom: 4 },
  mealText: { fontSize: 11, fontFamily: "Inter_500Medium", textAlign: "center" },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 30 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 },
  modalTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  searchInput: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 10, fontSize: 14 },
  recipeRow: { flexDirection: "row", alignItems: "center", borderWidth: 1, borderRadius: 10, padding: 12, marginBottom: 8 },
  recipeName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  recipeMeta: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  cookableBadge: { backgroundColor: "#dcfce7", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  cookableText: { fontSize: 10, fontFamily: "Inter_600SemiBold", color: "#166534" },
  suggestBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 10 },
  suggestBtnText: { color: "#f97316", fontFamily: "Inter_600SemiBold", fontSize: 13 },
  pushBtn: { marginTop: 4, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#dcfce7", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 },
  pushBtnText: { fontSize: 9, fontFamily: "Inter_600SemiBold", color: "#16a34a" },
  weekMissingBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderWidth: 1, borderRadius: 12, paddingVertical: 10 },
  weekMissingBtnText: { color: "#16a34a", fontFamily: "Inter_600SemiBold", fontSize: 13 },
  dayMissingBtn: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#dcfce7", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  dayMissingBtnText: { fontSize: 10, fontFamily: "Inter_600SemiBold", color: "#16a34a" },
  missingBadge: { marginTop: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, alignSelf: "center" },
  missingBadgeText: { fontSize: 9, fontFamily: "Inter_600SemiBold" },
  previewHint: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  previewRecipeCard: { borderWidth: 1, borderRadius: 10, padding: 10, marginBottom: 10 },
  previewRecipeHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6 },
  previewRecipeName: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1, marginRight: 8 },
  previewItemRow: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 10 },
  previewCheckbox: { width: 18, height: 18, borderWidth: 1.5, borderColor: "#cbd5e1", borderRadius: 4, alignItems: "center", justifyContent: "center" },
  previewItemName: { flex: 1, fontSize: 13, fontFamily: "Inter_500Medium" },
  previewItemMeta: { fontSize: 10, fontFamily: "Inter_400Regular" },
  previewFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: "#e5e7eb" },
  previewBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, alignItems: "center", justifyContent: "center", minWidth: 70 },
});
