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
  Modal,
  Image,
} from "react-native";
import { useMemo, useState } from "react";
import { Feather } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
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
  useDeleteLearnedPreference,
  useGetFridgeScan,
  useConfirmScanItem,
  useRejectScanItem,
  useAnalyzeFridgeScan,
  getListPantryItemsQueryKey,
  getListPantryStaplesQueryKey,
  getListFridgeScansQueryKey,
  getListLearnedPreferencesQueryKey,
  getGetFridgeScanQueryKey,
} from "@workspace/api-client-react";
import type {
  PantryItemDetail,
  PantryStaple,
  CreatePantryItemRequestLocation,
  FridgeDetectedItem,
} from "@workspace/api-client-react";

import { useColors } from "@/hooks/useColors";
import { AuthImage } from "@/components/AuthImage";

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
  const dismissedItem = useMemo(
    () =>
      (learnedQ.data?.items ?? []).find(
        (p) => p.key === STAPLES_DISMISS_KEY && p.value?.value === true,
      ),
    [learnedQ.data],
  );
  const suggestionsDismissed = !!dismissedItem;
  const dismissReady = !learnedQ.isLoading;
  const setDismissedFlag = useCreateLearnedPreference();
  const deleteLearnedPref = useDeleteLearnedPreference();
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

  function restoreSuggestions() {
    if (!dismissedItem) return;
    deleteLearnedPref.mutate(
      { id: dismissedItem.id },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: STAPLES_DISMISS_QUERY_KEY });
        },
        onError: () => Alert.alert("Couldn't restore suggestions", "Please try again."),
      },
    );
  }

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

      {dismissReady && suggestionsDismissed && visibleSuggestions.length > 0 ? (
        <View style={{ marginTop: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
            Staple suggestions are hidden.
          </Text>
          <Pressable
            onPress={restoreSuggestions}
            disabled={deleteLearnedPref.isPending}
            hitSlop={8}
          >
            <Text style={{ color: "#0d9488", fontSize: 11, fontFamily: "Inter_600SemiBold", opacity: deleteLearnedPref.isPending ? 0.5 : 1 }}>
              {deleteLearnedPref.isPending ? "Restoring…" : "Show suggestions again"}
            </Text>
          </Pressable>
        </View>
      ) : null}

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

function isAutoAdded(d: FridgeDetectedItem): boolean {
  return !!d.pantryItemId;
}

function confidenceLabel(c: number | null | undefined): string {
  if (c === null || c === undefined) return "—";
  return `${Math.round(c * 100)}%`;
}

function DetectedItemRow({
  scanId,
  item,
}: {
  scanId: string;
  item: FridgeDetectedItem;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const confirmMutation = useConfirmScanItem();
  const rejectMutation = useRejectScanItem();
  const autoAdded = isAutoAdded(item);

  const defaultQuantity = item.estimatedQuantity ?? 1;
  const defaultUnit = item.unit ?? "";
  const [editing, setEditing] = useState(false);
  const [quantityText, setQuantityText] = useState(String(defaultQuantity));
  const [unitText, setUnitText] = useState(defaultUnit);

  function invalidateAfterChange() {
    qc.invalidateQueries({ queryKey: getGetFridgeScanQueryKey(scanId) });
    qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
    qc.invalidateQueries({ queryKey: getListFridgeScansQueryKey() });
  }

  function handleAccept() {
    const parsed = parseFloat(quantityText.replace(",", "."));
    const quantity = Number.isFinite(parsed) && parsed > 0 ? parsed : defaultQuantity;
    const trimmedUnit = unitText.trim();
    const unit = trimmedUnit.length > 0 ? trimmedUnit : null;
    confirmMutation.mutate(
      {
        id: scanId,
        itemId: item.id,
        data: {
          quantity,
          unit,
        },
      },
      {
        onSuccess: invalidateAfterChange,
        onError: () => Alert.alert("Couldn't add item", "Please try again."),
      },
    );
  }

  function handleReject() {
    rejectMutation.mutate(
      { id: scanId, itemId: item.id },
      {
        onSuccess: invalidateAfterChange,
        onError: () => Alert.alert("Couldn't dismiss item", "Please try again."),
      },
    );
  }

  const badgeStyle = autoAdded
    ? { bg: "#dcfce7", border: "#86efac", fg: "#166534", icon: "check-circle" as const, label: "Added to pantry" }
    : { bg: "#fef3c7", border: "#fcd34d", fg: "#92400e", icon: "alert-circle" as const, label: "Needs review" };

  const busy = confirmMutation.isPending || rejectMutation.isPending;

  return (
    <View
      style={{
        paddingVertical: 10,
        borderTopWidth: 1,
        borderTopColor: colors.border,
        gap: 6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text
            style={{
              color: colors.foreground,
              fontSize: 14,
              fontFamily: "Inter_600SemiBold",
            }}
          >
            {item.name}
          </Text>
          <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>
            {[
              item.category,
              item.estimatedQuantity != null
                ? `~${item.estimatedQuantity}${item.unit ? ` ${item.unit}` : ""}`
                : item.unit,
              `Confidence ${confidenceLabel(item.confidence)}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Text>
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            backgroundColor: badgeStyle.bg,
            borderColor: badgeStyle.border,
            borderWidth: 1,
            borderRadius: 999,
            paddingHorizontal: 8,
            paddingVertical: 3,
          }}
        >
          <Feather name={badgeStyle.icon} size={11} color={badgeStyle.fg} />
          <Text style={{ color: badgeStyle.fg, fontSize: 11, fontFamily: "Inter_500Medium" }}>
            {badgeStyle.label}
          </Text>
        </View>
      </View>

      {!autoAdded ? (
        <>
          {editing ? (
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4, alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.mutedForeground, fontSize: 10, marginBottom: 2 }}>
                  Quantity
                </Text>
                <TextInput
                  value={quantityText}
                  onChangeText={setQuantityText}
                  keyboardType="decimal-pad"
                  editable={!busy}
                  placeholder={String(defaultQuantity)}
                  placeholderTextColor={colors.mutedForeground}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    fontSize: 13,
                    color: colors.foreground,
                    backgroundColor: colors.background,
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.mutedForeground, fontSize: 10, marginBottom: 2 }}>
                  Unit
                </Text>
                <TextInput
                  value={unitText}
                  onChangeText={setUnitText}
                  autoCapitalize="none"
                  editable={!busy}
                  placeholder={defaultUnit || "e.g. lbs"}
                  placeholderTextColor={colors.mutedForeground}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 6,
                    paddingHorizontal: 8,
                    paddingVertical: 6,
                    fontSize: 13,
                    color: colors.foreground,
                    backgroundColor: colors.background,
                  }}
                />
              </View>
            </View>
          ) : (
            <TouchableOpacity
              onPress={() => setEditing(true)}
              disabled={busy}
              style={{ marginTop: 2, flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Feather name="edit-2" size={11} color={colors.mutedForeground} />
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                Edit quantity or unit
              </Text>
            </TouchableOpacity>
          )}
        <View style={{ flexDirection: "row", gap: 8, marginTop: 6 }}>
          <TouchableOpacity
            onPress={handleAccept}
            disabled={busy}
            style={{
              flex: 1,
              backgroundColor: "#0ea5e9",
              opacity: busy ? 0.5 : 1,
              paddingVertical: 8,
              borderRadius: 8,
              alignItems: "center",
              flexDirection: "row",
              justifyContent: "center",
              gap: 6,
            }}
          >
            <Feather name="plus" size={12} color="#fff" />
            <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
              {confirmMutation.isPending ? "Adding…" : "Add to pantry"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={handleReject}
            disabled={busy}
            style={{
              backgroundColor: colors.muted,
              opacity: busy ? 0.5 : 1,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 8,
              alignItems: "center",
              flexDirection: "row",
              gap: 6,
            }}
          >
            <Feather name="x" size={12} color={colors.foreground} />
            <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
              Dismiss
            </Text>
          </TouchableOpacity>
        </View>
        </>
      ) : null}
    </View>
  );
}

function ScanDetailModal({
  scanId,
  visible,
  onClose,
}: {
  scanId: string | null;
  visible: boolean;
  onClose: () => void;
}) {
  const colors = useColors();
  const detailQuery = useGetFridgeScan(scanId ?? "", {
    query: {
      queryKey: getGetFridgeScanQueryKey(scanId ?? ""),
      enabled: !!scanId && visible,
    },
  });

  const data = detailQuery.data;
  const detected = data?.detectedItems ?? [];
  const autoAddedCount = detected.filter(isAutoAdded).length;
  const reviewCount = detected.length - autoAddedCount;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
            <Feather name="camera" size={16} color="#14b8a6" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.foreground, fontSize: 15, fontFamily: "Inter_600SemiBold" }}>
              Scan details
            </Text>
            {data?.scan ? (
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                {formatScanDate(data.scan.scannedAt)}
                {data.scan.visionModel ? ` · ${data.scan.visionModel}` : ""}
              </Text>
            ) : null}
          </View>
          <Pressable onPress={onClose} style={{ padding: 6 }}>
            <Feather name="x" size={20} color={colors.foreground} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 12 }}>
          {detailQuery.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
          ) : detailQuery.isError || !data ? (
            <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
              Couldn't load this scan. Pull to refresh or try again later.
            </Text>
          ) : (
            <>
              {data.scan.imageUrl ? (
                <View
                  style={{
                    width: "100%",
                    aspectRatio: 4 / 3,
                    borderRadius: 12,
                    overflow: "hidden",
                    backgroundColor: colors.muted,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <AuthImage
                    src={data.scan.imageUrl}
                    style={{ width: "100%", height: "100%" }}
                    resizeMode="cover"
                    fallback={
                      <View
                        style={{
                          flex: 1,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Feather name="image" size={28} color={colors.mutedForeground} />
                        <Text
                          style={{
                            color: colors.mutedForeground,
                            fontSize: 11,
                            marginTop: 6,
                          }}
                        >
                          Photo unavailable
                        </Text>
                      </View>
                    }
                  />
                </View>
              ) : null}
              {data.scan.summary ? (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <Text
                    style={{
                      color: colors.foreground,
                      fontSize: 13,
                      fontFamily: "Inter_500Medium",
                    }}
                  >
                    {data.scan.summary}
                  </Text>
                </View>
              ) : null}

              <View style={{ flexDirection: "row", gap: 8 }}>
                <View
                  style={[
                    styles.statBox,
                    { backgroundColor: "#dcfce7", borderColor: "#86efac" },
                  ]}
                >
                  <Text style={{ color: "#166534", fontSize: 18, fontFamily: "Inter_700Bold" }}>
                    {autoAddedCount}
                  </Text>
                  <Text style={{ color: "#166534", fontSize: 11 }}>Auto-added</Text>
                </View>
                <View
                  style={[
                    styles.statBox,
                    { backgroundColor: "#fef3c7", borderColor: "#fcd34d" },
                  ]}
                >
                  <Text style={{ color: "#92400e", fontSize: 18, fontFamily: "Inter_700Bold" }}>
                    {reviewCount}
                  </Text>
                  <Text style={{ color: "#92400e", fontSize: 11 }}>Need review</Text>
                </View>
                <View
                  style={[
                    styles.statBox,
                    { backgroundColor: colors.muted, borderColor: colors.border },
                  ]}
                >
                  <Text
                    style={{ color: colors.foreground, fontSize: 18, fontFamily: "Inter_700Bold" }}
                  >
                    {detected.length}
                  </Text>
                  <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>Detected</Text>
                </View>
              </View>

              <View
                style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Text
                  style={{
                    color: colors.foreground,
                    fontSize: 13,
                    fontFamily: "Inter_600SemiBold",
                    marginBottom: 4,
                  }}
                >
                  Detected items
                </Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                  High-confidence detections were added to your pantry automatically. Review the
                  rest and accept the ones you have.
                </Text>
                {detected.length === 0 ? (
                  <Text
                    style={{
                      color: colors.mutedForeground,
                      fontSize: 12,
                      marginTop: 12,
                    }}
                  >
                    Nothing was detected in this scan.
                  </Text>
                ) : (
                  <View style={{ marginTop: 4 }}>
                    {detected.map((item) => (
                      <DetectedItemRow key={item.id} scanId={data.scan.id} item={item} />
                    ))}
                  </View>
                )}
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

function assessPhotoQuality(asset: ImagePicker.ImagePickerAsset): string | null {
  const w = asset.width ?? 0;
  const h = asset.height ?? 0;
  const minSide = Math.min(w, h);
  if (minSide > 0 && minSide < 600) {
    return "This photo looks low-resolution — try moving closer or using a better camera.";
  }
  const fileSize = asset.fileSize;
  if (fileSize && w > 0 && h > 0) {
    const bpp = fileSize / (w * h);
    if (bpp < 0.05) {
      return "This photo looks dark or blurry — consider retaking with more light.";
    }
  }
  return null;
}

function ScansSection() {
  const colors = useColors();
  const qc = useQueryClient();
  const scansQuery = useListFridgeScans(undefined, {
    query: { queryKey: getListFridgeScansQueryKey() },
  });
  const analyze = useAnalyzeFridgeScan();
  const scans = scansQuery.data?.scans ?? [];
  const [openScanId, setOpenScanId] = useState<string | null>(null);
  const [pendingAsset, setPendingAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [pendingSource, setPendingSource] = useState<"camera" | "library">("camera");
  const isScanning = analyze.isPending;

  async function pickFromCamera(): Promise<ImagePicker.ImagePickerAsset | null> {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Camera access needed", "Enable camera access in Settings to scan your fridge.");
      return null;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.6,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    return result.assets[0];
  }

  async function pickFromLibrary(): Promise<ImagePicker.ImagePickerAsset | null> {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Photo access needed", "Enable photo access in Settings to upload a fridge photo.");
      return null;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      base64: true,
      quality: 0.6,
      allowsEditing: false,
    });
    if (result.canceled || !result.assets[0]) return null;
    return result.assets[0];
  }

  async function runScan(asset: ImagePicker.ImagePickerAsset) {
    if (!asset.base64) {
      Alert.alert("Couldn't read photo", "Please try a different photo.");
      return;
    }
    const mime = asset.mimeType ?? "image/jpeg";
    const dataUrl = `data:${mime};base64,${asset.base64}`;
    try {
      const result = await analyze.mutateAsync({
        data: { imageBase64: dataUrl, source: "mobile" },
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: getListFridgeScansQueryKey() }),
        qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() }),
      ]);
      const detected = result.detectedItems.length;
      const added = result.pantryItemsUpserted;
      Alert.alert(
        "Scan complete",
        detected === 0
          ? "I couldn't spot any items. Try a clearer, well-lit photo."
          : `Detected ${detected} item${detected === 1 ? "" : "s"} · ${added} auto-added to pantry.`,
      );
    } catch (err) {
      const message =
        err instanceof Error && err.message
          ? err.message
          : "Couldn't analyze that photo. Please try again.";
      Alert.alert("Scan failed", message);
    }
  }

  async function handleCamera() {
    if (isScanning) return;
    const asset = await pickFromCamera();
    if (!asset) return;
    setPendingSource("camera");
    setPendingAsset(asset);
  }

  async function handleLibrary() {
    if (isScanning) return;
    const asset = await pickFromLibrary();
    if (!asset) return;
    setPendingSource("library");
    setPendingAsset(asset);
  }

  async function handleRetake() {
    if (isScanning) return;
    const asset = pendingSource === "camera" ? await pickFromCamera() : await pickFromLibrary();
    if (!asset) {
      setPendingAsset(null);
      return;
    }
    setPendingAsset(asset);
  }

  async function handleConfirmScan() {
    if (!pendingAsset || isScanning) return;
    const asset = pendingAsset;
    setPendingAsset(null);
    await runScan(asset);
  }

  function handleCancelPreview() {
    if (isScanning) return;
    setPendingAsset(null);
  }

  const qualityWarning = pendingAsset ? assessPhotoQuality(pendingAsset) : null;

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.cardHeader}>
        <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
          <Feather name="camera" size={16} color="#14b8a6" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Scan my fridge</Text>
          <Text style={[styles.cardDesc, { color: colors.mutedForeground }]}>
            Snap or upload a photo. AI detects items and auto-adds the high-confidence ones — tap a scan to review the rest.
          </Text>
        </View>
      </View>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <TouchableOpacity
          onPress={handleCamera}
          disabled={isScanning}
          style={{
            flex: 1,
            backgroundColor: "#14b8a6",
            opacity: isScanning ? 0.6 : 1,
            paddingVertical: 10,
            borderRadius: 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          {isScanning ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Feather name="camera" size={14} color="#fff" />
          )}
          <Text style={{ color: "#fff", fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
            {isScanning ? "Scanning…" : "Take photo"}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleLibrary}
          disabled={isScanning}
          style={{
            flex: 1,
            backgroundColor: colors.muted,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: isScanning ? 0.6 : 1,
            paddingVertical: 10,
            borderRadius: 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <Feather name="image" size={14} color={colors.foreground} />
          <Text style={{ color: colors.foreground, fontSize: 12, fontFamily: "Inter_600SemiBold" }}>
            Upload photo
          </Text>
        </TouchableOpacity>
      </View>

      <Text
        style={{
          color: colors.mutedForeground,
          fontSize: 11,
          marginTop: 10,
          fontFamily: "Inter_600SemiBold",
        }}
      >
        Recent scans
      </Text>

      {scansQuery.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
      ) : scans.length === 0 ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 6 }}>
          No scans yet. Take a photo above or say "scan my fridge".
        </Text>
      ) : (
        <View style={{ marginTop: 4 }}>
          {scans.slice(0, 5).map((scan) => (
            <Pressable
              key={scan.id}
              onPress={() => setOpenScanId(scan.id)}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                paddingVertical: 10,
                borderTopWidth: 1,
                borderTopColor: colors.border,
                opacity: pressed ? 0.6 : 1,
              })}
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
                  {formatScanDate(scan.scannedAt)} · {scan.detectedCount} detected
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
            </Pressable>
          ))}
        </View>
      )}

      <ScanDetailModal
        scanId={openScanId}
        visible={openScanId !== null}
        onClose={() => setOpenScanId(null)}
      />

      <Modal
        visible={pendingAsset !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={handleCancelPreview}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 16,
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            <View style={[styles.iconBox, { backgroundColor: "#14b8a618" }]}>
              <Feather name="camera" size={16} color="#14b8a6" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.foreground, fontSize: 15, fontFamily: "Inter_600SemiBold" }}>
                Preview photo
              </Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                Make sure items are clear and well-lit before scanning.
              </Text>
            </View>
            <Pressable
              onPress={handleCancelPreview}
              disabled={isScanning}
              style={{ padding: 6, opacity: isScanning ? 0.5 : 1 }}
            >
              <Feather name="x" size={20} color={colors.foreground} />
            </Pressable>
          </View>

          <View style={{ flex: 1, padding: 16, gap: 12 }}>
            <View
              style={{
                flex: 1,
                borderRadius: 12,
                overflow: "hidden",
                backgroundColor: colors.muted,
                borderWidth: 1,
                borderColor: colors.border,
              }}
            >
              {pendingAsset ? (
                <Image
                  source={{ uri: pendingAsset.uri }}
                  style={{ width: "100%", height: "100%" }}
                  resizeMode="contain"
                />
              ) : null}
            </View>

            {qualityWarning ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 8,
                  padding: 10,
                  borderRadius: 10,
                  backgroundColor: "#f59e0b18",
                  borderWidth: 1,
                  borderColor: "#f59e0b66",
                }}
              >
                <Feather name="alert-triangle" size={14} color="#b45309" style={{ marginTop: 1 }} />
                <Text
                  style={{
                    flex: 1,
                    color: colors.foreground,
                    fontSize: 12,
                    lineHeight: 16,
                  }}
                >
                  {qualityWarning}
                </Text>
              </View>
            ) : null}

            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity
                onPress={handleRetake}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: colors.muted,
                  borderWidth: 1,
                  borderColor: colors.border,
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <Feather
                  name={pendingSource === "camera" ? "camera" : "image"}
                  size={14}
                  color={colors.foreground}
                />
                <Text style={{ color: colors.foreground, fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
                  Retake
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleConfirmScan}
                disabled={isScanning}
                style={{
                  flex: 1,
                  backgroundColor: "#14b8a6",
                  opacity: isScanning ? 0.6 : 1,
                  paddingVertical: 12,
                  borderRadius: 10,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                {isScanning ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Feather name="check" size={14} color="#fff" />
                )}
                <Text style={{ color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" }}>
                  {isScanning ? "Scanning…" : "Scan this"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  statBox: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
  },
});
