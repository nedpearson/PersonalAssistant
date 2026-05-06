import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useState } from "react";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Grocery management will be available in a future update.");
}

const CATEGORIES = [
  { id: "produce", label: "Produce", emoji: "🥦", count: 0 },
  { id: "dairy", label: "Dairy & Eggs", emoji: "🥛", count: 0 },
  { id: "meat", label: "Meat & Seafood", emoji: "🥩", count: 0 },
  { id: "pantry", label: "Pantry", emoji: "🫙", count: 0 },
  { id: "beverages", label: "Beverages", emoji: "🧃", count: 0 },
  { id: "frozen", label: "Frozen", emoji: "🧊", count: 0 },
];

export default function GroceriesScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Add button bar */}
      <View style={[styles.actionBar, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
        <Pressable
          onPress={showComingSoon}
          style={[styles.addBtn, { backgroundColor: colors.primary + "15", borderColor: colors.primary + "30" }]}
        >
          {isIOS ? (
            <SymbolView name="plus" size={14} tintColor={colors.primary} />
          ) : (
            <Feather name="plus" size={14} color={colors.primary} />
          )}
          <Text style={[styles.addBtnText, { color: colors.primary }]}>Add item</Text>
        </Pressable>
        <StatusBadge status="coming-soon" />
      </View>

      <ScrollView contentContainerStyle={[styles.list, { paddingBottom: 110 }]}>
        {CATEGORIES.map((cat) => (
          <Pressable
            key={cat.id}
            onPress={showComingSoon}
            style={[styles.categoryRow, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text style={styles.categoryEmoji}>{cat.emoji}</Text>
            <View style={styles.categoryContent}>
              <Text style={[styles.categoryLabel, { color: colors.foreground }]}>{cat.label}</Text>
              <Text style={[styles.categoryCount, { color: colors.mutedForeground }]}>
                {cat.count === 0 ? "Empty" : `${cat.count} items`}
              </Text>
            </View>
            {isIOS ? (
              <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
            ) : (
              <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
            )}
          </Pressable>
        ))}

        <View style={styles.footer}>
          <Text style={[styles.footerText, { color: colors.mutedForeground }]}>
            Your grocery list will sync with your meal plan and DoorDash orders.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  actionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 10,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  addBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  list: { padding: 16, gap: 8 },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  categoryEmoji: { fontSize: 22 },
  categoryContent: { flex: 1 },
  categoryLabel: { fontSize: 15, fontFamily: "Inter_500Medium", marginBottom: 2 },
  categoryCount: { fontSize: 12, fontFamily: "Inter_400Regular" },
  footer: { marginTop: 12, paddingHorizontal: 4 },
  footerText: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
});
