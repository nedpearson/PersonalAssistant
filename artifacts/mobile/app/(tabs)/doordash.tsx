import { useState, useCallback, useEffect } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  Linking,
  Alert,
  ActivityIndicator,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import {
  useGetDoorDashGroceryItems,
  useGetDoorDashPreferredStore,
  useSetDoorDashPreferredStore,
  useCreateDoorDashHandoff,
  useListDoorDashDrafts,
  useAddItemToDoorDashDraft,
  useRemovePantryStaple,
  useListPantryStaples,
} from "@workspace/api-client-react";

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function DoorDashScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingStore, setEditingStore] = useState(false);
  const [storeInput, setStoreInput] = useState("");

  const { data: groceryData, isLoading: groceryLoading } = useGetDoorDashGroceryItems();

  useEffect(() => {
    if (groceryData?.items) {
      setSelectedIds(new Set(groceryData.items.map((i) => i.id)));
    }
  }, [groceryData]);
  const { data: storeData, refetch: refetchStore } = useGetDoorDashPreferredStore();
  const setStore = useSetDoorDashPreferredStore();
  const createHandoff = useCreateDoorDashHandoff();
  const { data: draftsData, refetch: refetchDrafts } = useListDoorDashDrafts();
  const addItemToDraft = useAddItemToDoorDashDraft();
  const removeStaple = useRemovePantryStaple();
  const { data: staplesData, refetch: refetchStaples } = useListPantryStaples();

  const [openStaple, setOpenStaple] = useState<{ draftId: string; name: string } | null>(null);
  const [stapleQty, setStapleQty] = useState("1");
  const [stapleUnit, setStapleUnit] = useState("");

  const lookupRemembered = useCallback(
    (name: string): { qty: string; unit: string } => {
      const norm = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim()
        .slice(0, 64);
      const match = staplesData?.staples?.find((s) => s.name === norm);
      return {
        qty:
          match?.lastQuantity != null && match.lastQuantity > 0
            ? String(match.lastQuantity)
            : "1",
        unit: match?.lastUnit ?? "",
      };
    },
    [staplesData],
  );

  const openStapleEditor = useCallback(
    (draftId: string, name: string) => {
      const remembered = lookupRemembered(name);
      setOpenStaple({ draftId, name });
      setStapleQty(remembered.qty);
      setStapleUnit(remembered.unit);
    },
    [lookupRemembered],
  );

  const closeStapleEditor = useCallback(() => {
    setOpenStaple(null);
    setStapleQty("1");
    setStapleUnit("");
  }, []);

  const onSkippedStaplePress = useCallback(
    (draftId: string, name: string) => {
      const isOpen = openStaple?.draftId === draftId && openStaple?.name === name;
      if (isOpen) {
        closeStapleEditor();
      } else {
        openStapleEditor(draftId, name);
      }
    },
    [openStaple, openStapleEditor, closeStapleEditor],
  );

  const handleAddStapleToDraft = useCallback(
    async (draftId: string, name: string) => {
      const qtyNum = Number(stapleQty);
      if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
        Alert.alert("Invalid quantity", "Quantity must be greater than 0.");
        return;
      }
      const unitTrimmed = stapleUnit.trim();
      try {
        await addItemToDraft.mutateAsync({
          draftId,
          data: {
            name,
            quantity: qtyNum,
            unit: unitTrimmed === "" ? null : unitTrimmed,
          },
        });
        await Promise.all([refetchDrafts(), refetchStaples()]);
        closeStapleEditor();
      } catch {
        Alert.alert("Error", "Couldn't add to draft. Please try again.");
      }
    },
    [stapleQty, stapleUnit, addItemToDraft, refetchDrafts, refetchStaples, closeStapleEditor],
  );

  const handleStopTreatingAsStaple = useCallback(
    async (name: string) => {
      try {
        await removeStaple.mutateAsync({ name: encodeURIComponent(name) });
        await Promise.all([refetchDrafts(), refetchStaples()]);
        closeStapleEditor();
      } catch {
        Alert.alert("Error", "Couldn't update memory. Please try again.");
      }
    },
    [removeStaple, refetchDrafts, refetchStaples, closeStapleEditor],
  );

  const items = groceryData?.items ?? [];
  const drafts = draftsData?.drafts ?? [];

  const toggleItem = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback(() => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  }, [selectedIds.size, items]);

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

  async function saveStore() {
    const trimmed = storeInput.trim();
    if (!trimmed) return;
    const isUrl = trimmed.startsWith("http");
    await setStore.mutateAsync({
      data: isUrl
        ? { storeUrl: trimmed, storeName: undefined, storeId: undefined }
        : { storeName: trimmed, storeUrl: undefined, storeId: undefined },
    });
    await refetchStore();
    setEditingStore(false);
    setStoreInput("");
  }

  async function openInDoorDash() {
    const chosen = items.filter((i) => selectedIds.has(i.id));
    if (chosen.length === 0) {
      Alert.alert("Select items", "Please select at least one item to order.");
      return;
    }
    try {
      const result = await createHandoff.mutateAsync({
        data: {
          storeName: storeData?.storeName ?? undefined,
          storeId: storeData?.storeId ?? undefined,
          storeUrl: storeData?.storeUrl ?? undefined,
          items: chosen.map((i) => ({
            groceryItemId: i.id,
            name: i.name,
            quantity: i.quantity ?? 1,
            unit: i.unit ?? undefined,
          })),
        },
      });
      await refetchDrafts();
      await Linking.openURL(result.deepLinkUrl);
    } catch {
      Alert.alert("Error", "Could not open DoorDash. Please try again.");
    }
  }

  const allSelected = items.length > 0 && selectedIds.size === items.length;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Hero */}
      <View style={[styles.heroCard, { backgroundColor: "#ef444410", borderColor: "#ef444425" }]}>
        <View style={styles.heroRow}>
          <View style={[styles.heroIcon, { backgroundColor: "#ef444420" }]}>
            {isIOS ? (
              <SymbolView name="car.2" size={24} tintColor="#ef4444" />
            ) : (
              <Feather name="truck" size={22} color="#ef4444" />
            )}
          </View>
          <View style={styles.heroText}>
            <Text style={[styles.heroTitle, { color: colors.foreground }]}>DoorDash</Text>
            <Text style={[styles.heroDesc, { color: colors.mutedForeground }]}>
              {selectedIds.size > 0
                ? `${selectedIds.size} item${selectedIds.size !== 1 ? "s" : ""} selected`
                : "Select items from your grocery list"}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={openInDoorDash}
          disabled={createHandoff.isPending || selectedIds.size === 0}
          style={[
            styles.openBtn,
            { opacity: createHandoff.isPending || selectedIds.size === 0 ? 0.5 : 1 },
          ]}
        >
          {createHandoff.isPending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : isIOS ? (
            <SymbolView name="arrow.up.right.square" size={16} tintColor="#fff" />
          ) : (
            <Feather name="external-link" size={15} color="#fff" />
          )}
          <Text style={styles.openBtnText}>
            {createHandoff.isPending ? "Opening…" : "Open in DoorDash"}
          </Text>
        </Pressable>
      </View>

      {/* Preferred store */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Preferred Store</Text>
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {editingStore ? (
          <View style={styles.storeEditRow}>
            <TextInput
              autoFocus
              value={storeInput}
              onChangeText={setStoreInput}
              placeholder="Store name or DoorDash URL"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.storeInput, { color: colors.foreground, borderColor: colors.border }]}
              returnKeyType="done"
              onSubmitEditing={saveStore}
            />
            <Pressable
              onPress={saveStore}
              disabled={setStore.isPending}
              style={styles.saveBtnSmall}
            >
              <Text style={styles.saveBtnText}>Save</Text>
            </Pressable>
            <Pressable onPress={() => setEditingStore(false)} style={styles.cancelBtn}>
              <Text style={[styles.cancelBtnText, { color: colors.mutedForeground }]}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            onPress={() => {
              setStoreInput(storeData?.storeUrl ?? storeData?.storeName ?? "");
              setEditingStore(true);
            }}
            style={styles.storeRow}
          >
            <View style={{ flex: 1 }}>
              {storeData?.storeName || storeData?.storeUrl ? (
                <Text style={[styles.storeName, { color: colors.foreground }]} numberOfLines={1}>
                  {storeData.storeUrl ?? storeData.storeName}
                </Text>
              ) : (
                <Text style={[styles.storePlaceholder, { color: colors.mutedForeground }]}>
                  Tap to set a preferred store
                </Text>
              )}
            </View>
            {isIOS ? (
              <SymbolView name="pencil" size={14} tintColor={colors.mutedForeground} />
            ) : (
              <Feather name="edit-2" size={13} color={colors.mutedForeground} />
            )}
          </Pressable>
        )}
      </View>

      {/* Grocery items */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionLabel, { color: colors.mutedForeground, marginTop: 0 }]}>
          Grocery List
        </Text>
        {items.length > 0 && (
          <Pressable onPress={toggleAll}>
            <Text style={[styles.toggleAllText, { color: "#ef4444" }]}>
              {allSelected ? "Deselect all" : "Select all"}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {groceryLoading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color="#ef4444" />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyBox}>
            {isIOS ? (
              <SymbolView name="cart" size={28} tintColor={colors.mutedForeground} />
            ) : (
              <Feather name="shopping-cart" size={26} color={colors.mutedForeground} />
            )}
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Your grocery list is empty
            </Text>
          </View>
        ) : (
          items.map((item, idx) => {
            const checked = selectedIds.has(item.id);
            return (
              <Pressable
                key={item.id}
                onPress={() => toggleItem(item.id)}
                style={[
                  styles.itemRow,
                  { borderColor: colors.border },
                  idx === 0 && { borderTopWidth: 0 },
                ]}
              >
                <View
                  style={[
                    styles.checkbox,
                    checked
                      ? { backgroundColor: "#ef4444", borderColor: "#ef4444" }
                      : { backgroundColor: "transparent", borderColor: colors.mutedForeground },
                  ]}
                >
                  {checked && <Feather name="check" size={11} color="#fff" />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemName, { color: colors.foreground }]}>{item.name}</Text>
                  {item.categoryName ? (
                    <Text style={[styles.itemCat, { color: colors.mutedForeground }]}>
                      {item.categoryName}
                    </Text>
                  ) : null}
                </View>
                {(item.quantity !== 1 || item.unit) && (
                  <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>
                    {item.quantity}
                    {item.unit ? ` ${item.unit}` : ""}
                  </Text>
                )}
              </Pressable>
            );
          })
        )}
      </View>

      {/* Recent orders */}
      {drafts.length > 0 && (
        <>
          <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Recent Orders</Text>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {drafts.map((draft, idx) => (
              <View
                key={draft.id}
                style={[
                  styles.draftRow,
                  { borderColor: colors.border },
                  idx === 0 && { borderTopWidth: 0 },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                    <Text style={[styles.draftStore, { color: colors.foreground }]}>
                      {draft.storeName ?? "DoorDash"}
                    </Text>
                    <Text style={[styles.draftTime, { color: colors.mutedForeground }]}>
                      {timeAgo(draft.createdAt)}
                    </Text>
                  </View>
                  <Text style={[styles.draftItems, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {draft.items.map((i) => i.name).join(", ")}
                  </Text>
                  {draft.skippedStaples && draft.skippedStaples.length > 0 && (
                    <View
                      style={styles.skippedStaplesBox}
                      testID={`draft-skipped-staples-${draft.id}`}
                    >
                      <View style={styles.skippedStaplesHeader}>
                        <Feather name="star" size={12} color="#b45309" />
                        <Text style={styles.skippedStaplesLabel}>
                          You usually have this — skipped:
                        </Text>
                        <Pressable onPress={() => openMemoryPage()} hitSlop={8}>
                          <Text style={styles.skippedStaplesLink}>Manage</Text>
                        </Pressable>
                      </View>
                      <View style={styles.skippedStaplesChips}>
                        {draft.skippedStaples.map((name) => {
                          const isOpen =
                            openStaple?.draftId === draft.id && openStaple?.name === name;
                          return (
                            <Pressable
                              key={name}
                              onPress={() => onSkippedStaplePress(draft.id, name)}
                              testID={`skipped-staple-chip-${draft.id}-${name}`}
                              style={[
                                styles.skippedStapleChip,
                                isOpen && styles.skippedStapleChipOpen,
                              ]}
                            >
                              <Text style={styles.skippedStapleChipText}>{name}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                      {openStaple?.draftId === draft.id && (() => {
                        const busy = addItemToDraft.isPending || removeStaple.isPending;
                        return (
                        <View
                          style={styles.skippedStapleEditor}
                          testID={`skipped-staple-menu-${draft.id}-${openStaple.name}`}
                        >
                          <Text style={styles.skippedStapleEditorTitle}>
                            Add {openStaple.name} to draft
                          </Text>
                          <View style={styles.skippedStapleEditorRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.skippedStapleEditorLabel}>Quantity</Text>
                              <TextInput
                                value={stapleQty}
                                onChangeText={setStapleQty}
                                keyboardType="decimal-pad"
                                testID={`skipped-staple-qty-${draft.id}-${openStaple.name}`}
                                style={styles.skippedStapleInput}
                              />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.skippedStapleEditorLabel}>Unit</Text>
                              <TextInput
                                value={stapleUnit}
                                onChangeText={setStapleUnit}
                                placeholder="e.g. gallon"
                                placeholderTextColor="#a8a29e"
                                maxLength={32}
                                testID={`skipped-staple-unit-${draft.id}-${openStaple.name}`}
                                style={styles.skippedStapleInput}
                              />
                            </View>
                          </View>
                          <View style={styles.skippedStapleBtnRow}>
                            <Pressable
                              disabled={addItemToDraft.isPending || removeStaple.isPending}
                              onPress={() =>
                                handleAddStapleToDraft(draft.id, openStaple.name)
                              }
                              testID={`skipped-staple-add-${draft.id}-${openStaple.name}`}
                              style={[styles.skippedStapleAddBtn, busy && { opacity: 0.5 }]}
                            >
                              <Text style={styles.skippedStapleAddBtnText}>Add</Text>
                            </Pressable>
                            <Pressable
                              disabled={addItemToDraft.isPending || removeStaple.isPending}
                              onPress={() => closeStapleEditor()}
                              testID={`skipped-staple-cancel-${draft.id}-${openStaple.name}`}
                              style={[styles.skippedStapleCancelBtn, busy && { opacity: 0.5 }]}
                            >
                              <Text style={styles.skippedStapleCancelBtnText}>Cancel</Text>
                            </Pressable>
                          </View>
                          <Pressable
                            disabled={addItemToDraft.isPending || removeStaple.isPending}
                            onPress={() => handleStopTreatingAsStaple(openStaple.name)}
                            style={[styles.skippedStapleStopBtn, busy && { opacity: 0.5 }]}
                          >
                            <Text style={styles.skippedStapleStopBtnText}>
                              Stop treating as a staple
                            </Text>
                          </Pressable>
                        </View>
                        );
                      })()}
                    </View>
                  )}
                </View>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  heroCard: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  heroRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  heroIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  heroText: { flex: 1 },
  heroTitle: { fontSize: 16, fontFamily: "Inter_700Bold", marginBottom: 2 },
  heroDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  openBtn: {
    backgroundColor: "#ef4444",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  openBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
  },
  toggleAllText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  card: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  storeRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 14,
    gap: 8,
  },
  storeName: { fontSize: 14, fontFamily: "Inter_500Medium" },
  storePlaceholder: { fontSize: 14, fontFamily: "Inter_400Regular" },
  storeEditRow: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10 },
  storeInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  saveBtnSmall: {
    backgroundColor: "#ef4444",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  saveBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  cancelBtn: { paddingHorizontal: 6, paddingVertical: 7 },
  cancelBtnText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  itemName: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 1 },
  itemCat: { fontSize: 11, fontFamily: "Inter_400Regular" },
  itemQty: { fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyBox: { padding: 32, alignItems: "center", gap: 10 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },
  draftRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
    gap: 8,
  },
  draftStore: { fontSize: 13, fontFamily: "Inter_500Medium", marginBottom: 2 },
  draftItems: { fontSize: 11, fontFamily: "Inter_400Regular" },
  draftTime: { fontSize: 11, fontFamily: "Inter_400Regular" },
  skippedStaplesBox: {
    marginTop: 6,
    backgroundColor: "#fffbeb",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 6,
  },
  skippedStaplesHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  skippedStaplesChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  skippedStapleChip: {
    backgroundColor: "#fff",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  skippedStapleChipOpen: {
    borderColor: "#f59e0b",
    backgroundColor: "#fef3c7",
  },
  skippedStapleChipText: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: "#92400e",
  },
  skippedStapleEditor: {
    marginTop: 4,
    backgroundColor: "#fff",
    borderColor: "#fde68a",
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    gap: 8,
  },
  skippedStapleEditorTitle: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#78350f",
  },
  skippedStapleEditorRow: {
    flexDirection: "row",
    gap: 8,
  },
  skippedStapleEditorLabel: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    color: "#78716c",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  skippedStapleInput: {
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "#1c1917",
    backgroundColor: "#fff",
  },
  skippedStapleBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  skippedStapleAddBtn: {
    flex: 1,
    backgroundColor: "#d97706",
    borderRadius: 6,
    paddingVertical: 7,
    alignItems: "center",
  },
  skippedStapleAddBtnText: {
    color: "#fff",
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
  },
  skippedStapleCancelBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#e7e5e4",
    borderRadius: 6,
    paddingVertical: 7,
    alignItems: "center",
    backgroundColor: "#fff",
  },
  skippedStapleCancelBtnText: {
    color: "#44403c",
    fontSize: 12,
    fontFamily: "Inter_500Medium",
  },
  skippedStapleStopBtn: {
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#fef3c7",
  },
  skippedStapleStopBtnText: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
    color: "#78716c",
  },
  skippedStaplesLabel: {
    flex: 1,
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    color: "#92400e",
  },
  skippedStaplesLink: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#b45309",
    textDecorationLine: "underline",
  },
});
