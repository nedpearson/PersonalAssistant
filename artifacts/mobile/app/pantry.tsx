import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useMemo, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListPantryItems,
  useCreatePantryItem,
  useUpdatePantryItem,
  useDeletePantryItem,
  useListPantryStaples,
  useAddPantryStaple,
  useRemovePantryStaple,
  useListFridgeScans,
  useListLearnedPreferences,
  useCreateLearnedPreference,
  getListPantryItemsQueryKey,
  getListPantryStaplesQueryKey,
  getListFridgeScansQueryKey,
  getListLearnedPreferencesQueryKey,
} from "@workspace/api-client-react";
import type {
  PantryItemDetail,
  PantryStaple,
  CreatePantryItemRequestLocation,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

const LOCATIONS = ["pantry", "fridge", "freezer"] as const;
type Location = (typeof LOCATIONS)[number];

function formatScanDate(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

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
const STAPLES_DISMISS_KEY = "staples_suggestions_dismissed";
const STAPLES_DISMISS_PARAMS = { category: STAPLES_DISMISS_CATEGORY };
const STAPLES_DISMISS_QUERY_KEY = getListLearnedPreferencesQueryKey(
  STAPLES_DISMISS_PARAMS,
);

function StaplesSection() {
  const colors = useColors();
  const qc = useQueryClient();
  const staplesQuery = useListPantryStaples({
    query: { queryKey: getListPantryStaplesQueryKey() },
  });
  const addStaple = useAddPantryStaple();
  const removeStaple = useRemovePantryStaple();
  const [name, setName] = useState("");

  const staples: PantryStaple[] = staplesQuery.data?.staples ?? [];

  const learnedQ = useListLearnedPreferences(STAPLES_DISMISS_PARAMS, {
    query: { queryKey: STAPLES_DISMISS_QUERY_KEY },
  });
  const suggestionsDismissed = useMemo(
    () =>
      (learnedQ.data?.items ?? []).some(
        (p) => p.key === STAPLES_DISMISS_KEY && p.value?.value === true,
      ),
    [learnedQ.data],
  );
  const dismissReady = !learnedQ.isLoading;
  const setDismissedFlag = useCreateLearnedPreference();
  const [pendingSuggestion, setPendingSuggestion] = useState<string | null>(null);
  const stapleNameSet = useMemo(
    () => new Set(staples.map((s) => s.name.toLowerCase().trim())),
    [staples],
  );
  const visibleSuggestions = useMemo(
    () => SUGGESTED_STAPLES.filter((label) => !stapleNameSet.has(label.toLowerCase().trim())),
    [stapleNameSet],
  );
  const showSuggestions =
    !staplesQuery.isLoading &&
    dismissReady &&
    !suggestionsDismissed &&
    staples.length === 0 &&
    visibleSuggestions.length > 0;

  function dismissSuggestions() {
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

  function handleAddSuggestion(label: string) {
    if (pendingSuggestion) return;
    setPendingSuggestion(label);
    addStaple.mutate(
      { data: { name: label, source: "mobile" } },
      {
        onSuccess: () => {
          invalidate();
          setPendingSuggestion(null);
        },
        onError: () => {
          setPendingSuggestion(null);
          Alert.alert("Couldn't add staple", "Please try again.");
        },
      },
    );
  }

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
  }

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    addStaple.mutate(
      { data: { name: trimmed, source: "mobile" } },
      {
        onSuccess: () => {
          setName("");
          invalidate();
        },
        onError: () => Alert.alert("Couldn't add staple", "Please try again."),
      },
    );
  }

  function handleRemove(s: PantryStaple) {
    Alert.alert(
      "Remove staple?",
      `Meal previews will start asking about "${s.label}" again.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () =>
            removeStaple.mutate(
              { name: s.name },
              {
                onSuccess: invalidate,
                onError: () => Alert.alert("Couldn't remove", "Please try again."),
              },
            ),
        },
      ],
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: "#f59e0b18" }]}>
          <Feather name="star" size={16} color="#f59e0b" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>
            Pantry staples ({staples.length})
          </Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Items you usually have. Meal previews skip these by default.
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Add a staple (e.g. olive oil)"
          placeholderTextColor={colors.mutedForeground}
          style={{
            flex: 1,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 10,
            paddingHorizontal: 12,
            paddingVertical: 8,
            color: colors.foreground,
            fontSize: 13,
          }}
          onSubmitEditing={handleAdd}
          returnKeyType="done"
        />
        <TouchableOpacity
          onPress={handleAdd}
          disabled={addStaple.isPending || !name.trim()}
          style={{
            backgroundColor: "#f59e0b",
            opacity: addStaple.isPending || !name.trim() ? 0.5 : 1,
            paddingHorizontal: 14,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="plus" size={16} color="#fff" />
        </TouchableOpacity>
      </View>

      {showSuggestions ? (
        <View style={{ marginTop: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <Text style={{ color: colors.mutedForeground, fontSize: 11, fontFamily: "Inter_600SemiBold", letterSpacing: 0.5, textTransform: "uppercase" }}>
              Quick add common staples
            </Text>
            <Pressable onPress={dismissSuggestions} hitSlop={8}>
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Dismiss</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {visibleSuggestions.map((label) => {
              const isPending = pendingSuggestion === label;
              return (
                <Pressable
                  key={label}
                  onPress={() => handleAddSuggestion(label)}
                  disabled={!!pendingSuggestion}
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
                    opacity: pendingSuggestion && !isPending ? 0.5 : 1,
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
      ) : null}

      {staplesQuery.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
      ) : staples.length === 0 ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 10 }}>
          No staples yet. Add salt, oil, pepper, sugar, etc.
        </Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
          {staples.map((s) => (
            <Pressable
              key={s.name}
              onPress={() => handleRemove(s)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                backgroundColor: "#fef3c7",
                borderColor: "#fcd34d",
                borderWidth: 1,
                borderRadius: 999,
                paddingHorizontal: 10,
                paddingVertical: 5,
              }}
            >
              <Text style={{ color: "#92400e", fontSize: 12, fontFamily: "Inter_500Medium" }}>
                {s.label}
              </Text>
              <Feather name="x" size={12} color="#92400e" />
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function PantryItemRow({
  item,
  onChanged,
}: {
  item: PantryItemDetail;
  onChanged: () => void;
}) {
  const colors = useColors();
  const updateItem = useUpdatePantryItem();
  const deleteItem = useDeletePantryItem();
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(String(item.quantity));

  const expired = item.expiresOn && new Date(item.expiresOn) < new Date();

  function save() {
    const next = parseFloat(qty);
    if (!isFinite(next) || next < 0 || next > 10000) {
      setQty(String(item.quantity));
      setEditing(false);
      return;
    }
    if (next === item.quantity) {
      setEditing(false);
      return;
    }
    updateItem.mutate(
      { id: item.id, data: { quantity: next } },
      {
        onSuccess: () => {
          setEditing(false);
          onChanged();
        },
        onError: () => {
          setQty(String(item.quantity));
          setEditing(false);
          Alert.alert("Couldn't update");
        },
      },
    );
  }

  function handleDelete() {
    Alert.alert("Remove item?", `Remove "${item.name}" from your ${item.location}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          deleteItem.mutate(
            { id: item.id },
            { onSuccess: onChanged, onError: () => Alert.alert("Couldn't remove") },
          ),
      },
    ]);
  }

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingVertical: 8,
        borderTopWidth: 1,
        borderTopColor: colors.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text
          style={{
            color: expired ? "#dc2626" : colors.foreground,
            fontSize: 13,
            fontFamily: "Inter_500Medium",
          }}
        >
          {item.name}
          {expired ? <Text style={{ color: "#dc2626", fontSize: 11 }}>  · expired</Text> : null}
        </Text>
        {item.category || item.expiresOn ? (
          <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
            {[
              item.category,
              item.expiresOn
                ? `Expires ${new Date(item.expiresOn).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        ) : null}
      </View>

      {editing ? (
        <>
          <TextInput
            value={qty}
            onChangeText={setQty}
            keyboardType="decimal-pad"
            autoFocus
            onBlur={save}
            onSubmitEditing={save}
            style={{
              width: 60,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 8,
              paddingHorizontal: 8,
              paddingVertical: 4,
              color: colors.foreground,
              fontSize: 12,
              textAlign: "center",
            }}
          />
          {item.unit ? (
            <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{item.unit}</Text>
          ) : null}
        </>
      ) : (
        <Pressable
          onPress={() => setEditing(true)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 8,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
            {item.quantity}
          </Text>
          {item.unit ? (
            <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>{item.unit}</Text>
          ) : null}
          <Feather name="edit-2" size={10} color={colors.mutedForeground} />
        </Pressable>
      )}

      <Pressable onPress={handleDelete} style={{ padding: 6, borderRadius: 8 }}>
        <Feather name="trash-2" size={14} color={colors.mutedForeground} />
      </Pressable>
    </View>
  );
}

function ItemsSection({ location }: { location: Location }) {
  const colors = useColors();
  const qc = useQueryClient();
  const params = { location };
  const itemsQuery = useListPantryItems(params, {
    query: { queryKey: getListPantryItemsQueryKey(params) },
  });
  const createItem = useCreatePantryItem();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const [category, setCategory] = useState("");

  const items: PantryItemDetail[] = itemsQuery.data?.items ?? [];

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey(params) });
  }

  function resetForm() {
    setName("");
    setQty("1");
    setUnit("");
    setCategory("");
  }

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    createItem.mutate(
      {
        data: {
          name: trimmed,
          quantity: Math.max(0, Math.min(10000, parseFloat(qty) || 1)),
          unit: unit.trim() || undefined,
          category: category.trim() || undefined,
          location: location as CreatePantryItemRequestLocation,
        },
      },
      {
        onSuccess: () => {
          resetForm();
          setShowAdd(false);
          invalidate();
        },
        onError: () => Alert.alert("Couldn't add item", "Please try again."),
      },
    );
  }

  const inputStyle = {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    color: colors.foreground,
    fontSize: 13,
  } as const;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: "#0ea5e918" }]}>
          <Feather name="package" size={16} color="#0ea5e9" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>
            {location[0]?.toUpperCase()}
            {location.slice(1)} ({items.length})
          </Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Track what you currently have.
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setShowAdd((v) => !v)}
          style={{
            backgroundColor: showAdd ? colors.muted : "#0ea5e9",
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: 8,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
          }}
        >
          <Feather name={showAdd ? "x" : "plus"} size={12} color={showAdd ? colors.foreground : "#fff"} />
          <Text
            style={{
              color: showAdd ? colors.foreground : "#fff",
              fontSize: 11,
              fontFamily: "Inter_600SemiBold",
            }}
          >
            {showAdd ? "Cancel" : "Add"}
          </Text>
        </TouchableOpacity>
      </View>

      {showAdd ? (
        <View style={{ gap: 8, marginTop: 4 }}>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Item name *"
            placeholderTextColor={colors.mutedForeground}
            autoFocus
            style={inputStyle}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={qty}
              onChangeText={setQty}
              placeholder="Qty"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="decimal-pad"
              style={[inputStyle, { flex: 1 }]}
            />
            <TextInput
              value={unit}
              onChangeText={setUnit}
              placeholder="Unit (oz, lbs…)"
              placeholderTextColor={colors.mutedForeground}
              style={[inputStyle, { flex: 2 }]}
            />
          </View>
          <TextInput
            value={category}
            onChangeText={setCategory}
            placeholder="Category (optional)"
            placeholderTextColor={colors.mutedForeground}
            style={inputStyle}
          />
          <TouchableOpacity
            onPress={handleAdd}
            disabled={createItem.isPending || !name.trim()}
            style={{
              backgroundColor: "#0ea5e9",
              opacity: createItem.isPending || !name.trim() ? 0.5 : 1,
              paddingVertical: 10,
              borderRadius: 10,
              alignItems: "center",
            }}
          >
            <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
              {createItem.isPending ? "Adding…" : `Add to ${location}`}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {itemsQuery.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
      ) : items.length === 0 ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 10 }}>
          Nothing in your {location} yet.
        </Text>
      ) : (
        <View style={{ marginTop: 8 }}>
          {items.map((item) => (
            <PantryItemRow key={item.id} item={item} onChanged={invalidate} />
          ))}
        </View>
      )}
    </View>
  );
}

function ScansSection() {
  const colors = useColors();
  const scansQuery = useListFridgeScans(undefined, {
    query: { queryKey: getListFridgeScansQueryKey() },
  });
  const scans = scansQuery.data?.scans ?? [];

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
          <Feather name="camera" size={16} color="#14b8a6" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Recent AI scans</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Scans use computer vision to detect items and add them automatically.
          </Text>
        </View>
      </View>

      {scansQuery.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
      ) : scans.length === 0 ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 10 }}>
          No scans yet. Use voice ("scan my fridge") to start an AI scan.
        </Text>
      ) : (
        <View style={{ marginTop: 4 }}>
          {scans.slice(0, 5).map((scan) => (
            <View
              key={scan.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingVertical: 8,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  backgroundColor: "#14b8a618",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Feather name="camera" size={14} color="#14b8a6" />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={{ color: colors.foreground, fontSize: 13, fontFamily: "Inter_500Medium" }}
                  numberOfLines={1}
                >
                  {scan.summary || `Fridge scan · ${scan.detectedCount} item${scan.detectedCount === 1 ? "" : "s"}`}
                </Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                  {formatScanDate(scan.scannedAt)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default function PantryScreen() {
  const colors = useColors();
  const [activeTab, setActiveTab] = useState<Location>("fridge");

  return (
    <>
      <Stack.Screen options={{ title: "Pantry" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
      >
        <View style={[styles.header, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Pressable onPress={() => router.back()} style={{ padding: 6, marginRight: 4 }}>
            <Feather name="arrow-left" size={18} color={colors.foreground} />
          </Pressable>
          <View style={[styles.iconBox, { backgroundColor: "#0ea5e918" }]}>
            <Feather name="package" size={18} color="#0ea5e9" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]}>Pantry</Text>
            <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
              Items you have on hand and your usual staples.
            </Text>
          </View>
        </View>

        <StaplesSection />

        <View style={[styles.tabs, { backgroundColor: colors.card, borderColor: colors.border }]}>
          {LOCATIONS.map((loc) => {
            const active = loc === activeTab;
            return (
              <Pressable
                key={loc}
                onPress={() => setActiveTab(loc)}
                style={[
                  styles.tab,
                  active && { backgroundColor: colors.primary },
                ]}
              >
                <Text
                  style={{
                    color: active ? "#fff" : colors.foreground,
                    fontSize: 12,
                    fontFamily: "Inter_600SemiBold",
                    textTransform: "capitalize",
                  }}
                >
                  {loc}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ItemsSection location={activeTab} />

        <ScansSection />
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  headerTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  headerDesc: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  iconBox: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 8 },
  cardTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  cardDesc: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  tabs: {
    flexDirection: "row",
    gap: 4,
    borderWidth: 1,
    borderRadius: 12,
    padding: 4,
  },
  tab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: "center",
    borderRadius: 8,
  },
});
