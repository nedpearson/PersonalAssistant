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
import { useState } from "react";
import { Feather } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListPantryItems,
  useCreatePantryItem,
  useDeletePantryItem,
  useListPantryStaples,
  useAddPantryStaple,
  useRemovePantryStaple,
  getListPantryItemsQueryKey,
  getListPantryStaplesQueryKey,
} from "@workspace/api-client-react";
import type {
  PantryItemDetail,
  PantryStaple,
  CreatePantryItemRequestLocation,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

const LOCATIONS = ["pantry", "fridge", "freezer"] as const;
type Location = (typeof LOCATIONS)[number];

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

function ItemsSection({ location }: { location: Location }) {
  const colors = useColors();
  const qc = useQueryClient();
  const params = { location };
  const itemsQuery = useListPantryItems(params, {
    query: { queryKey: getListPantryItemsQueryKey(params) },
  });
  const createItem = useCreatePantryItem();
  const deleteItem = useDeletePantryItem();
  const [name, setName] = useState("");

  const items: PantryItemDetail[] = itemsQuery.data?.items ?? [];

  function invalidate() {
    qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey(params) });
  }

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) return;
    createItem.mutate(
      { data: { name: trimmed, location: location as CreatePantryItemRequestLocation } },
      {
        onSuccess: () => {
          setName("");
          invalidate();
        },
        onError: () => Alert.alert("Couldn't add item", "Please try again."),
      },
    );
  }

  function handleDelete(item: PantryItemDetail) {
    Alert.alert("Remove item?", `Remove "${item.name}" from your ${location}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          deleteItem.mutate(
            { id: item.id },
            { onSuccess: invalidate, onError: () => Alert.alert("Couldn't remove") },
          ),
      },
    ]);
  }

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
      </View>

      <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={`Add to ${location}`}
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
          disabled={createItem.isPending || !name.trim()}
          style={{
            backgroundColor: "#0ea5e9",
            opacity: createItem.isPending || !name.trim() ? 0.5 : 1,
            paddingHorizontal: 14,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Feather name="plus" size={16} color="#fff" />
        </TouchableOpacity>
      </View>

      {itemsQuery.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 10 }} />
      ) : items.length === 0 ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 12, marginTop: 10 }}>
          Nothing in your {location} yet.
        </Text>
      ) : (
        <View style={{ marginTop: 8 }}>
          {items.map((item) => (
            <View
              key={item.id}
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
                <Text style={{ color: colors.foreground, fontSize: 13, fontFamily: "Inter_500Medium" }}>
                  {item.name}
                </Text>
                {item.category || item.unit ? (
                  <Text style={{ color: colors.mutedForeground, fontSize: 11 }}>
                    {[item.category, item.unit ? `${item.quantity} ${item.unit}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => handleDelete(item)}
                style={{ padding: 6, borderRadius: 8 }}
              >
                <Feather name="trash-2" size={14} color={colors.mutedForeground} />
              </Pressable>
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
