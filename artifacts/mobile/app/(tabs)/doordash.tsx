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
import { router } from "expo-router";
import { useColors } from "@/hooks/useColors";
import {
  useGetDoorDashGroceryItems,
  useGetDoorDashPreferredStore,
  useSetDoorDashPreferredStore,
  useCreateDoorDashHandoff,
  useListDoorDashDrafts,
  useReorderLastDoorDash,
} from "@workspace/api-client-react";
import { SkippedStaplesChips } from "@/components/SkippedStaplesChips";

type WebPlaceholder = Window | null;

function openPlaceholderForWeb(): WebPlaceholder {
  if (Platform.OS !== "web") return null;
  if (typeof window === "undefined") return null;
  try {
    return window.open("", "_blank", "noopener,noreferrer");
  } catch {
    return null;
  }
}

function closePlaceholder(placeholder: WebPlaceholder): void {
  if (placeholder && !placeholder.closed) {
    try {
      placeholder.close();
    } catch {
      /* ignore */
    }
  }
}

async function openExternal(url: string, placeholder: WebPlaceholder): Promise<void> {
  if (Platform.OS === "web") {
    if (placeholder && !placeholder.closed) {
      try {
        placeholder.location.href = url;
        return;
      } catch {
        /* fall through to Linking */
      }
    }
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
  }
  try {
    await Linking.openURL(url);
  } catch {
    /* deep link target may not be installed */
  }
}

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
  const reorderMutation = useReorderLastDoorDash();
  const [reorderingDraftId, setReorderingDraftId] = useState<string | null>(null);

  async function handleReorderDraft(draftId: string) {
    if (reorderingDraftId) return;
    // On web, open a placeholder window synchronously inside the click
    // handler so popup blockers (and iframe sandboxes) don't suppress
    // the navigation once the async mutation resolves.
    const placeholder = openPlaceholderForWeb();
    setReorderingDraftId(draftId);
    try {
      const result = await reorderMutation.mutateAsync({ data: { draftId } });
      await refetchDrafts();
      Alert.alert("New draft created", "Opening DoorDash…");
      if (result?.deepLinkUrl) {
        await openExternal(result.deepLinkUrl, placeholder);
      } else {
        closePlaceholder(placeholder);
      }
    } catch {
      closePlaceholder(placeholder);
      Alert.alert("Couldn't reorder", "Please try again.");
    } finally {
      setReorderingDraftId(null);
    }
  }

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
    const placeholder = openPlaceholderForWeb();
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
      await openExternal(result.deepLinkUrl, placeholder);
    } catch {
      closePlaceholder(placeholder);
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
          <View style={styles.sectionHeader}>
            <Text
              style={[styles.sectionLabel, { color: colors.mutedForeground, marginTop: 0 }]}
            >
              Recent Orders
            </Text>
            <Pressable
              onPress={() => router.push("/doordash-history")}
              testID="link-all-past-orders"
              hitSlop={8}
            >
              <Text style={[styles.toggleAllText, { color: "#ef4444" }]}>
                View all →
              </Text>
            </Pressable>
          </View>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {drafts.map((draft, idx) => {
              const isReordering = reorderingDraftId === draft.id;
              return (
              <View
                key={draft.id}
                testID={`recent-draft-row-${draft.id}`}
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
                  <View style={styles.draftActionsRow}>
                    <Pressable
                      testID={`recent-draft-reorder-${draft.id}`}
                      onPress={() => handleReorderDraft(draft.id)}
                      disabled={isReordering || reorderingDraftId !== null}
                      style={({ pressed }) => [
                        styles.reorderBtn,
                        (isReordering || reorderingDraftId !== null) && { opacity: 0.6 },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      {isReordering ? (
                        <ActivityIndicator size="small" color="#ef4444" />
                      ) : (
                        <Feather name="refresh-cw" size={12} color="#ef4444" />
                      )}
                      <Text style={styles.reorderBtnText}>
                        {isReordering ? "Reordering…" : "Reorder"}
                      </Text>
                    </Pressable>
                  </View>
                  {draft.skippedStaples && draft.skippedStaples.length > 0 && (
                    <SkippedStaplesChips
                      draftId={draft.id}
                      skippedStaples={draft.skippedStaples}
                      onChanged={async () => {
                        await refetchDrafts();
                      }}
                    />
                  )}
                </View>
              </View>
              );
            })}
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
  draftActionsRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
  },
  reorderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
  },
  reorderBtnText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#ef4444",
  },
});
