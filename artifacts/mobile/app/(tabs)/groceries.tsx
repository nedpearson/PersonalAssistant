import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { useState, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListGroceryLists,
  useListGroceryCategories,
  useCreateGroceryList,
  useCreateGroceryItem,
  useUpdateGroceryItem,
  useDeleteGroceryItem,
  useToggleGroceryItem,
  useClearPurchasedItems,
  useGetItemsForList,
  getListGroceryListsQueryKey,
  getGetItemsForListQueryKey,
  getListGroceryItemsQueryKey,
} from "@workspace/api-client-react";
import type {
  GroceryListItem,
  GroceryItemDetail,
  GroceryCategoryItem,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

// ─── Category emoji map ───────────────────────────────────────────────────────
const CAT_EMOJI: Record<string, string> = {
  Produce: "🥦",
  Dairy: "🥛",
  "Dairy & Eggs": "🥛",
  Meat: "🥩",
  "Meat & Seafood": "🥩",
  Frozen: "🧊",
  Pantry: "🫙",
  Drinks: "🧃",
  Beverages: "🧃",
  Snacks: "🍿",
  Household: "🏠",
  "School Lunch": "🎒",
  Kids: "🧸",
  Cleaning: "🧹",
  Toiletries: "🧴",
  Pet: "🐾",
  Other: "📦",
};

function catEmoji(name: string) {
  return CAT_EMOJI[name] ?? "📦";
}

// ─── Add / Edit Item Modal ────────────────────────────────────────────────────

interface ItemModalProps {
  visible: boolean;
  onClose: () => void;
  listId: string;
  categories: GroceryCategoryItem[];
  editItem?: GroceryItemDetail | null;
}

function ItemModal({ visible, onClose, listId, categories, editItem }: ItemModalProps) {
  const colors = useColors();
  const qc = useQueryClient();

  const [name, setName] = useState(editItem?.name ?? "");
  const [quantity, setQuantity] = useState(
    editItem?.quantity != null ? String(editItem.quantity) : ""
  );
  const [unit, setUnit] = useState(editItem?.unit ?? "");
  const [notes, setNotes] = useState(editItem?.notes ?? "");
  const [catIdx, setCatIdx] = useState(0);

  // Reset on open
  const onShow = () => {
    setName(editItem?.name ?? "");
    setQuantity(editItem?.quantity != null ? String(editItem.quantity) : "");
    setUnit(editItem?.unit ?? "");
    setNotes(editItem?.notes ?? "");
    const defaultIdx = editItem?.categoryId
      ? categories.findIndex((c) => c.id === editItem.categoryId) + 1
      : 0;
    setCatIdx(defaultIdx < 0 ? 0 : defaultIdx);
  };

  const createItem = useCreateGroceryItem({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(listId) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        onClose();
      },
      onError() {
        Alert.alert("Error", "Failed to add item. Please try again.");
      },
    },
  });

  const updateItem = useUpdateGroceryItem({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(listId) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        onClose();
      },
      onError() {
        Alert.alert("Error", "Failed to update item. Please try again.");
      },
    },
  });

  function handleSave() {
    if (!name.trim()) {
      Alert.alert("Name required", "Please enter an item name.");
      return;
    }
    const qty = quantity ? parseFloat(quantity) : undefined;
    const selectedCat = catIdx > 0 ? categories[catIdx - 1] : null;
    const payload = {
      name: name.trim(),
      listId,
      quantity: qty && !isNaN(qty) ? qty : undefined,
      unit: unit.trim() || undefined,
      notes: notes.trim() || undefined,
      categoryId: selectedCat?.id ?? undefined,
    };
    if (editItem) {
      updateItem.mutate({ id: editItem.id, data: payload });
    } else {
      createItem.mutate({ data: payload });
    }
  }

  const busy = createItem.isPending || updateItem.isPending;

  const catOptions = ["No category", ...categories.map((c) => `${catEmoji(c.name)} ${c.name}`)];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onShow={onShow}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalOverlay}>
        <View style={[styles.modalSheet, { backgroundColor: colors.card }]}>
          {/* Header */}
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>
              {editItem ? "Edit Item" : "Add Item"}
            </Text>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Feather name="x" size={20} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
            {/* Name */}
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Name *</Text>
            <TextInput
              style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
              placeholder="e.g. Whole milk"
              placeholderTextColor={colors.mutedForeground}
              value={name}
              onChangeText={setName}
              autoFocus={!editItem}
            />

            {/* Qty + Unit row */}
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Qty</Text>
                <TextInput
                  style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
                  placeholder="1"
                  placeholderTextColor={colors.mutedForeground}
                  keyboardType="numeric"
                  value={quantity}
                  onChangeText={setQuantity}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Unit</Text>
                <TextInput
                  style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
                  placeholder="gal, oz…"
                  placeholderTextColor={colors.mutedForeground}
                  value={unit}
                  onChangeText={setUnit}
                />
              </View>
            </View>

            {/* Category scroll-picker */}
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
              {catOptions.map((label, idx) => (
                <Pressable
                  key={idx}
                  onPress={() => setCatIdx(idx)}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: catIdx === idx ? "#10b981" : colors.background,
                      borderColor: catIdx === idx ? "#10b981" : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.catChipText, { color: catIdx === idx ? "#fff" : colors.foreground }]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* Notes */}
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Notes</Text>
            <TextInput
              style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground }]}
              placeholder="Brand preference, note…"
              placeholderTextColor={colors.mutedForeground}
              value={notes}
              onChangeText={setNotes}
            />
          </ScrollView>

          {/* Footer */}
          <View style={[styles.modalFooter, { borderTopColor: colors.border }]}>
            <Pressable onPress={onClose} style={[styles.footerBtn, styles.cancelBtn, { borderColor: colors.border }]}>
              <Text style={{ color: colors.foreground, fontSize: 14, fontFamily: "Inter_500Medium" }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              disabled={busy}
              style={[styles.footerBtn, styles.saveBtn, busy && { opacity: 0.6 }]}
            >
              {busy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={{ color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" }}>
                  {editItem ? "Save" : "Add Item"}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── List Picker Modal ────────────────────────────────────────────────────────

interface ListPickerProps {
  visible: boolean;
  onClose: () => void;
  lists: GroceryListItem[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreateNew: () => void;
}

function ListPicker({ visible, onClose, lists, activeId, onSelect, onCreateNew }: ListPickerProps) {
  const colors = useColors();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.modalOverlay} onPress={onClose}>
        <View style={[styles.listPickerSheet, { backgroundColor: colors.card }]}>
          <Text style={[styles.modalTitle, { color: colors.foreground, paddingHorizontal: 16, paddingTop: 16 }]}>
            Shopping Lists
          </Text>
          <ScrollView>
            {lists.map((list) => (
              <Pressable
                key={list.id}
                onPress={() => { onSelect(list.id); onClose(); }}
                style={[
                  styles.listPickerRow,
                  { borderBottomColor: colors.border },
                  activeId === list.id && { backgroundColor: colors.primary + "15" },
                ]}
              >
                <Feather name="shopping-bag" size={16} color={activeId === list.id ? "#10b981" : colors.mutedForeground} />
                <Text style={[styles.listPickerName, { color: colors.foreground }]}>{list.name}</Text>
                {list.isDefault && (
                  <Text style={[styles.defaultBadge, { color: colors.mutedForeground }]}>default</Text>
                )}
                {activeId === list.id && (
                  <Feather name="check" size={16} color="#10b981" style={{ marginLeft: "auto" }} />
                )}
              </Pressable>
            ))}
            <Pressable
              onPress={() => { onCreateNew(); onClose(); }}
              style={[styles.listPickerRow, { borderBottomColor: colors.border }]}
            >
              <Feather name="plus" size={16} color="#10b981" />
              <Text style={[styles.listPickerName, { color: "#10b981" }]}>New list…</Text>
            </Pressable>
          </ScrollView>
        </View>
      </Pressable>
    </Modal>
  );
}

// ─── Create List Modal ────────────────────────────────────────────────────────

function CreateListModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const qc = useQueryClient();
  const [name, setName] = useState("");

  const create = useCreateGroceryList({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListGroceryListsQueryKey() });
        setName("");
        onClose();
      },
      onError() { Alert.alert("Error", "Failed to create list."); },
    },
  });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.modalOverlay}>
        <View style={[styles.createListSheet, { backgroundColor: colors.card }]}>
          <Text style={[styles.modalTitle, { color: colors.foreground }]}>New List</Text>
          <TextInput
            style={[styles.textInput, { backgroundColor: colors.background, borderColor: colors.border, color: colors.foreground, marginVertical: 12 }]}
            placeholder="List name"
            placeholderTextColor={colors.mutedForeground}
            value={name}
            onChangeText={setName}
            autoFocus
          />
          <View style={styles.row}>
            <Pressable onPress={onClose} style={[styles.footerBtn, styles.cancelBtn, { flex: 1, borderColor: colors.border }]}>
              <Text style={{ color: colors.foreground, fontFamily: "Inter_500Medium" }}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={() => name.trim() && create.mutate({ data: { name: name.trim() } })}
              disabled={create.isPending || !name.trim()}
              style={[styles.footerBtn, styles.saveBtn, { flex: 1 }, !name.trim() && { opacity: 0.5 }]}
            >
              {create.isPending ? <ActivityIndicator color="#fff" size="small" /> : (
                <Text style={{ color: "#fff", fontFamily: "Inter_600SemiBold" }}>Create</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────

export default function GroceriesScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const isIOS = Platform.OS === "ios";

  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [listPickerOpen, setListPickerOpen] = useState(false);
  const [createListOpen, setCreateListOpen] = useState(false);
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [editItem, setEditItem] = useState<GroceryItemDetail | null>(null);
  const [filter, setFilter] = useState<"all" | "pending" | "purchased">("pending");
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(["uncategorized"]));

  const { data: listsData, isLoading: listsLoading } = useListGroceryLists();
  const { data: catsData } = useListGroceryCategories();

  const lists: GroceryListItem[] = (listsData as unknown as { lists?: GroceryListItem[] })?.lists ?? [];
  const categories: GroceryCategoryItem[] = (catsData as unknown as { categories?: GroceryCategoryItem[] })?.categories ?? [];

  const activeList = useMemo(() => {
    if (activeListId) return lists.find((l) => l.id === activeListId) ?? null;
    return lists.find((l) => l.isDefault) ?? lists[0] ?? null;
  }, [lists, activeListId]);

  const { data: itemsData, isLoading: itemsLoading } = useGetItemsForList(
    activeList?.id ?? ""
  );

  const toggle = useToggleGroceryItem({
    mutation: {
      onSuccess() {
        if (activeList) qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(activeList.id) });
      },
    },
  });

  const deleteItem = useDeleteGroceryItem({
    mutation: {
      onSuccess() {
        if (activeList) qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(activeList.id) });
      },
    },
  });

  const clearPurchased = useClearPurchasedItems({
    mutation: {
      onSuccess() {
        if (activeList) qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(activeList.id) });
        Alert.alert("Done", "Purchased items cleared.");
      },
    },
  });

  const allItems: GroceryItemDetail[] = (itemsData as unknown as { items?: GroceryItemDetail[] })?.items ?? [];

  const filtered = useMemo(() => {
    if (filter === "pending") return allItems.filter((i) => !i.purchased);
    if (filter === "purchased") return allItems.filter((i) => i.purchased);
    return allItems;
  }, [allItems, filter]);

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; emoji: string; items: GroceryItemDetail[] }>();
    for (const item of filtered) {
      const key = item.categoryId ?? "uncategorized";
      const cat = categories.find((c) => c.id === item.categoryId);
      if (!map.has(key)) {
        map.set(key, { label: cat?.name ?? "Other", emoji: cat ? catEmoji(cat.name) : "📦", items: [] });
      }
      map.get(key)!.items.push(item);
    }
    return [...map.entries()].map(([key, val]) => ({ key, ...val }));
  }, [filtered, categories]);

  const pendingCount = allItems.filter((i) => !i.purchased).length;
  const purchasedCount = allItems.filter((i) => i.purchased).length;

  function confirmDelete(item: GroceryItemDetail) {
    Alert.alert("Remove item?", `"${item.name}" will be removed.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () => deleteItem.mutate({ id: item.id }),
      },
    ]);
  }

  function toggleCat(key: string) {
    setExpandedCats((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <View style={[styles.topBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable onPress={() => setListPickerOpen(true)} style={styles.listSelector}>
          <Feather name="shopping-cart" size={16} color="#10b981" />
          <Text style={[styles.listName, { color: colors.foreground }]}>
            {listsLoading ? "Loading…" : activeList?.name ?? "No list"}
          </Text>
          {isIOS ? (
            <SymbolView name="chevron.down" size={12} tintColor={colors.mutedForeground} />
          ) : (
            <Feather name="chevron-down" size={14} color={colors.mutedForeground} />
          )}
        </Pressable>

        <Pressable
          onPress={() => { setEditItem(null); setAddItemOpen(true); }}
          style={[styles.addBtn, { backgroundColor: "#10b981" }]}
        >
          {isIOS ? (
            <SymbolView name="plus" size={14} tintColor="#fff" />
          ) : (
            <Feather name="plus" size={14} color="#fff" />
          )}
          <Text style={styles.addBtnText}>Add</Text>
        </Pressable>
      </View>

      {/* ── Filter tabs ──────────────────────────────────────────────────────── */}
      <View style={[styles.filterBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        {(["all", "pending", "purchased"] as const).map((f) => {
          const count = f === "all" ? allItems.length : f === "pending" ? pendingCount : purchasedCount;
          return (
            <Pressable
              key={f}
              onPress={() => setFilter(f)}
              style={[styles.filterTab, filter === f && { borderBottomColor: "#10b981", borderBottomWidth: 2 }]}
            >
              <Text
                style={[
                  styles.filterTabText,
                  { color: filter === f ? "#10b981" : colors.mutedForeground },
                ]}
              >
                {f.charAt(0).toUpperCase() + f.slice(1)} ({count})
              </Text>
            </Pressable>
          );
        })}
        {purchasedCount > 0 && (
          <Pressable
            onPress={() =>
              Alert.alert("Clear purchased?", `Remove all ${purchasedCount} checked items?`, [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Clear",
                  style: "destructive",
                  onPress: () => activeList && clearPurchased.mutate({ id: activeList.id }),
                },
              ])
            }
            style={styles.clearBtn}
          >
            <Feather name="trash-2" size={14} color={colors.mutedForeground} />
          </Pressable>
        )}
      </View>

      {/* ── Items ────────────────────────────────────────────────────────────── */}
      {itemsLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color="#10b981" />
          <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>Loading items…</Text>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.centered}>
          <Feather name="shopping-cart" size={40} color={colors.mutedForeground} />
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
            {filter === "purchased" ? "Nothing purchased yet" : "List is empty"}
          </Text>
          {filter !== "purchased" && (
            <Pressable
              onPress={() => { setEditItem(null); setAddItemOpen(true); }}
              style={[styles.emptyAction, { backgroundColor: "#10b981" }]}
            >
              <Text style={{ color: "#fff", fontFamily: "Inter_500Medium", fontSize: 14 }}>Add First Item</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.scrollContent, { paddingBottom: 110 }]}>
          {grouped.map(({ key, label, emoji, items }) => {
            const expanded = expandedCats.has(key);
            return (
              <View key={key} style={[styles.catGroup, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Pressable onPress={() => toggleCat(key)} style={styles.catHeader}>
                  <Text style={styles.catEmoji}>{emoji}</Text>
                  <Text style={[styles.catLabel, { color: colors.foreground }]}>{label}</Text>
                  <View style={[styles.catBadge, { backgroundColor: colors.background }]}>
                    <Text style={[styles.catBadgeText, { color: colors.mutedForeground }]}>
                      {items.filter((i) => !i.purchased).length}/{items.length}
                    </Text>
                  </View>
                  <View style={{ marginLeft: "auto" }}>
                    {isIOS ? (
                      <SymbolView
                        name={expanded ? "chevron.up" : "chevron.down"}
                        size={12}
                        tintColor={colors.mutedForeground}
                      />
                    ) : (
                      <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.mutedForeground} />
                    )}
                  </View>
                </Pressable>

                {expanded && items.map((item) => (
                  <View key={item.id} style={[styles.itemRow, { borderTopColor: colors.border }]}>
                    <Pressable
                      onPress={() => toggle.mutate({ id: item.id })}
                      style={styles.checkbox}
                    >
                      {toggle.isPending ? (
                        <ActivityIndicator size="small" color="#10b981" />
                      ) : item.purchased ? (
                        isIOS ? (
                          <SymbolView name="checkmark.circle.fill" size={20} tintColor="#10b981" />
                        ) : (
                          <Feather name="check-circle" size={20} color="#10b981" />
                        )
                      ) : (
                        isIOS ? (
                          <SymbolView name="circle" size={20} tintColor={colors.mutedForeground} />
                        ) : (
                          <Feather name="circle" size={20} color={colors.mutedForeground} />
                        )
                      )}
                    </Pressable>

                    <Pressable
                      style={styles.itemContent}
                      onPress={() => { setEditItem(item); setAddItemOpen(true); }}
                    >
                      <Text
                        style={[
                          styles.itemName,
                          { color: item.purchased ? colors.mutedForeground : colors.foreground },
                          item.purchased ? styles.strikethrough : undefined,
                        ]}
                      >
                        {item.quantity != null && (
                          <Text style={styles.itemQty}>
                            {item.quantity}{item.unit ? ` ${item.unit} ` : " "}
                          </Text>
                        )}
                        {item.name}
                      </Text>
                      {item.notes ? (
                        <Text style={[styles.itemNotes, { color: colors.mutedForeground }]}>{item.notes}</Text>
                      ) : null}
                    </Pressable>

                    <Pressable onPress={() => confirmDelete(item)} style={styles.deleteBtn}>
                      {isIOS ? (
                        <SymbolView name="trash" size={16} tintColor={colors.mutedForeground} />
                      ) : (
                        <Feather name="trash-2" size={16} color={colors.mutedForeground} />
                      )}
                    </Pressable>
                  </View>
                ))}
              </View>
            );
          })}
        </ScrollView>
      )}

      {/* ── Modals ───────────────────────────────────────────────────────────── */}
      {activeList && (
        <ItemModal
          visible={addItemOpen}
          onClose={() => { setAddItemOpen(false); setEditItem(null); }}
          listId={activeList.id}
          categories={categories}
          editItem={editItem}
        />
      )}

      <ListPicker
        visible={listPickerOpen}
        onClose={() => setListPickerOpen(false)}
        lists={lists}
        activeId={activeList?.id ?? ""}
        onSelect={(id) => setActiveListId(id)}
        onCreateNew={() => setCreateListOpen(true)}
      />

      <CreateListModal visible={createListOpen} onClose={() => setCreateListOpen(false)} />
    </View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1 },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  listSelector: { flexDirection: "row", alignItems: "center", gap: 8 },
  listName: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  filterBar: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: 1,
    paddingHorizontal: 8,
  },
  filterTab: { flex: 1, alignItems: "center", paddingVertical: 10 },
  filterTabText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  clearBtn: { padding: 10 },
  scrollContent: { padding: 12, gap: 8 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12 },
  emptyTitle: { fontSize: 16, fontFamily: "Inter_500Medium", marginTop: 8 },
  emptyAction: { marginTop: 4, borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10 },
  loadingText: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 8 },
  catGroup: { borderRadius: 12, borderWidth: 1, overflow: "hidden", marginBottom: 8 },
  catHeader: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 12 },
  catEmoji: { fontSize: 18 },
  catLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  catBadge: { borderRadius: 99, paddingHorizontal: 8, paddingVertical: 2 },
  catBadgeText: { fontSize: 11, fontFamily: "Inter_400Regular" },
  itemRow: { flexDirection: "row", alignItems: "center", borderTopWidth: 1, paddingVertical: 10, paddingHorizontal: 12, gap: 10 },
  checkbox: { width: 28, alignItems: "center" },
  itemContent: { flex: 1 },
  itemName: { fontSize: 14, fontFamily: "Inter_400Regular" },
  itemQty: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#10b981" },
  itemNotes: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  strikethrough: { textDecorationLine: "line-through" },
  deleteBtn: { padding: 6 },
  // Modals
  modalOverlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  modalSheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: "90%" },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 12 },
  modalTitle: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  closeBtn: { padding: 4 },
  modalBody: { paddingHorizontal: 20, paddingBottom: 8 },
  fieldLabel: { fontSize: 13, fontFamily: "Inter_500Medium", marginBottom: 6, marginTop: 12 },
  textInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  row: { flexDirection: "row", gap: 10 },
  catScroll: { marginBottom: 4 },
  catChip: { borderWidth: 1, borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, marginRight: 8, marginBottom: 4, marginTop: 2 },
  catChipText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  modalFooter: { flexDirection: "row", gap: 10, padding: 16, borderTopWidth: 1 },
  footerBtn: { flex: 1, borderRadius: 10, paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  cancelBtn: { borderWidth: 1 },
  saveBtn: { backgroundColor: "#10b981" },
  listPickerSheet: { borderRadius: 16, margin: 20, maxHeight: "70%", overflow: "hidden" },
  listPickerRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  listPickerName: { fontSize: 15, fontFamily: "Inter_500Medium" },
  defaultBadge: { fontSize: 11, fontFamily: "Inter_400Regular" },
  createListSheet: { borderRadius: 16, margin: 24, padding: 20 },
});
