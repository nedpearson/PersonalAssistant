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
} from "react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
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
  getListRecipesQueryKey,
  getListGroceryItemsQueryKey,
} from "@workspace/api-client-react";
import type {
  MealPlanEntry,
  Recipe,
  UpsertMealPlanEntryRequestMealType,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEAL_TYPES = [
  { id: "breakfast", label: "Breakfast" },
  { id: "lunch", label: "Lunch" },
  { id: "dinner", label: "Dinner" },
] as const;

function startOfWeekMonday(d: Date): Date {
  const r = new Date(d);
  r.setHours(0, 0, 0, 0);
  const day = r.getDay(); // 0=Sun
  const diff = (day + 6) % 7; // days since Mon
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

function entryLabel(e: MealPlanEntry | undefined): string {
  if (!e) return "—";
  if (e.recipeName) return e.recipeName;
  if (e.notes) {
    const m = e.notes.match(/^label:\s*(.+)$/m);
    if (m) return m[1].trim();
  }
  return "Planned";
}

export default function MealsScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [weekStart, setWeekStart] = useState<Date>(() => startOfWeekMonday(new Date()));
  const weekStartStr = toIsoDate(weekStart);
  const days = useMemo(() => DAYS.map((label, i) => ({ label, date: addDays(weekStart, i) })), [weekStart]);

  const planQuery = useGetMealPlanForWeek(
    { weekStart: weekStartStr },
    { query: { queryKey: getGetMealPlanForWeekQueryKey({ weekStart: weekStartStr }) } },
  );
  const entries = planQuery.data?.entries ?? [];
  const entryByKey = useMemo(() => {
    const m = new Map<string, MealPlanEntry>();
    for (const e of entries) m.set(`${e.scheduledDate}|${e.mealType}`, e);
    return m;
  }, [entries]);

  const recipesQuery = useListRecipes(undefined, { query: { queryKey: getListRecipesQueryKey() } });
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
  const upsert = useUpsertMealPlanEntry({ mutation: { onSuccess: invalidate, onError: () => Alert.alert("Error", "Failed to save meal.") } });
  const remove = useDeleteMealPlanEntry({ mutation: { onSuccess: invalidate, onError: () => Alert.alert("Error", "Failed to clear meal.") } });

  const suggest = useSuggestMeals({
    mutation: {
      onSuccess: async (res) => {
        const cooks = res.suggestions?.cook ?? [];
        if (!cooks.length) {
          Alert.alert("No suggestions", res.spokenReply || "Add a few recipes first.");
          return;
        }
        const slots = days.map((d) => toIsoDate(d.date));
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
  const bulkSendingRef = useRef(false);
  const pushMissingDoordash = usePushMissingToDoordash({
    mutation: {
      onSuccess: (res) => {
        Alert.alert(
          res.itemCount > 0 ? "DoorDash draft created" : "Already cookable",
          res.spokenReply || `${res.itemCount} item(s) added to ${res.storeName ?? "draft"}.`,
        );
      },
      onError: () => Alert.alert("Error", "Could not create DoorDash draft."),
    },
  });
  const pushMissing = usePushMissingToGroceries({
    mutation: {
      onSuccess: (res) => {
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        if (bulkSendingRef.current) return;
        const added = res.addedCount ?? 0;
        Alert.alert(
          "Sent to groceries",
          added > 0 ? `Added ${added} missing item${added === 1 ? "" : "s"} to your default list.` : "Nothing was missing — you can cook this now!",
        );
      },
      onError: () => {
        if (bulkSendingRef.current) return;
        Alert.alert("Error", "Could not push missing ingredients.");
      },
    },
  });

  const [picker, setPicker] = useState<{ date: string; mealType: string } | null>(null);
  const [search, setSearch] = useState("");
  const [sendingScope, setSendingScope] = useState<string | null>(null);
  const filteredRecipes = recipes.filter((r) => !search.trim() || r.name.toLowerCase().includes(search.toLowerCase()));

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

  async function sendMissingForRecipes(recipeIds: string[], scopeKey: string, scopeLabel: string) {
    const ids = Array.from(new Set(recipeIds));
    if (ids.length === 0) {
      Alert.alert("Nothing planned", `No recipes planned for ${scopeLabel}.`);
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
      Alert.alert("Error", "Could not send missing ingredients.");
      return;
    }
    const parts: string[] = [];
    if (added) parts.push(`Added ${added} item${added === 1 ? "" : "s"} to your grocery list`);
    if (alreadyCookable) parts.push(`${alreadyCookable} already cookable`);
    if (failed) parts.push(`${failed} failed`);
    Alert.alert(added > 0 ? `Sent missing for ${scopeLabel}` : "Already cookable", parts.join("\n") || "Nothing was missing.");
  }

  function handlePick(recipe: Recipe | null, label?: string) {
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
    setPicker(null);
    setSearch("");
  }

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

      {/* Suggest meals */}
      <TouchableOpacity
        onPress={() => suggest.mutate({ data: { text: "Suggest meals for this week" } })}
        disabled={suggest.isPending}
        style={[styles.suggestBtn, { borderColor: "#f97316" }]}
      >
        <Feather name="zap" size={14} color="#f97316" />
        <Text style={styles.suggestBtnText}>{suggest.isPending ? "Thinking…" : "Suggest meals for this week"}</Text>
      </TouchableOpacity>

      {/* Send week's missing */}
      <TouchableOpacity
        onPress={() => sendMissingForRecipes(plannedRecipeIdsForWeek(), "week", "this week")}
        disabled={sendingScope !== null || plannedRecipeIdsForWeek().length === 0}
        style={[styles.weekMissingBtn, { borderColor: "#16a34a", opacity: plannedRecipeIdsForWeek().length === 0 ? 0.5 : 1 }]}
      >
        <Feather name="shopping-cart" size={14} color="#16a34a" />
        <Text style={styles.weekMissingBtnText}>
          {sendingScope === "week" ? "Sending…" : "Send week's missing to groceries"}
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

      {planQuery.isLoading ? (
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
                const scopeKey = `day:${dateStr}`;
                return (
                  <TouchableOpacity
                    onPress={() => sendMissingForRecipes(dayRecipeIds, scopeKey, `${d.label} ${d.date.getDate()}`)}
                    disabled={sendingScope !== null}
                    style={styles.dayMissingBtn}
                  >
                    <Feather name="shopping-cart" size={11} color="#16a34a" />
                    <Text style={styles.dayMissingBtnText}>
                      {sendingScope === scopeKey
                        ? "Sending…"
                        : !dayResolved
                          ? "Checking…"
                          : dayMissing > 0
                            ? `Send ${dayMissing} missing`
                            : "Ready to cook"}
                    </Text>
                  </TouchableOpacity>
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
                      if (!entry) return;
                      Alert.alert("Clear meal?", `${m.label}: ${entryLabel(entry)}`, [
                        { text: "Cancel", style: "cancel" },
                        { text: "Clear", style: "destructive", onPress: () => remove.mutate({ id: entry.id }) },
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
                          <View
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
                              {ready ? "Ready" : known ? `${slotMissing} missing` : "…"}
                            </Text>
                          </View>
                          <View style={{ flexDirection: "row", gap: 4, marginTop: 4 }}>
                            <TouchableOpacity
                              onPress={() => pushMissing.mutate({ data: { recipeId: entry.recipeId! } })}
                              disabled={ready || sendingScope !== null}
                              style={[styles.pushBtn, (ready || sendingScope !== null) && { opacity: 0.4 }]}
                            >
                              <Feather name="shopping-cart" size={10} color="#16a34a" />
                              <Text style={styles.pushBtnText}>List</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              onPress={() => pushMissingDoordash.mutate({ data: { recipeId: entry.recipeId! } })}
                              disabled={ready || sendingScope !== null}
                              style={[styles.pushBtn, { backgroundColor: "#fee2e2" }, (ready || sendingScope !== null) && { opacity: 0.4 }]}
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
                  onPress={() => handlePick(null, search.trim())}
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
                const cookable = cookableNames.has(r.name);
                return (
                  <TouchableOpacity
                    key={r.id}
                    onPress={() => handlePick(r)}
                    style={[styles.recipeRow, { borderColor: colors.border }]}
                  >
                    <Feather name="book" size={16} color="#f97316" />
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={[styles.recipeName, { color: colors.foreground }]}>{r.name}</Text>
                      <Text style={[styles.recipeMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                        {(r.category ?? "Recipe") + (r.servings ? ` · ${r.servings} servings` : "")}
                      </Text>
                    </View>
                    {cookable ? (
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
});
