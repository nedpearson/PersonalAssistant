import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Task management will be available in a future update.");
}

const CATEGORIES = [
  { label: "Today", count: 0, color: "#f59e0b" },
  { label: "Upcoming", count: 0, color: "#3b82f6" },
  { label: "Someday", count: 0, color: "#9ca3af" },
];

export default function TasksScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Add button */}
      <Pressable
        onPress={showComingSoon}
        style={[styles.addBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        {isIOS ? (
          <SymbolView name="plus" size={16} tintColor={colors.primary} />
        ) : (
          <Feather name="plus" size={16} color={colors.primary} />
        )}
        <Text style={[styles.addBtnText, { color: colors.primary }]}>Add task</Text>
        <StatusBadge status="coming-soon" style={{ marginLeft: "auto" }} />
      </Pressable>

      {/* Lists */}
      {CATEGORIES.map((cat) => (
        <View
          key={cat.label}
          style={[styles.categoryCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Pressable onPress={showComingSoon} style={styles.categoryHeader}>
            <View style={[styles.catDot, { backgroundColor: cat.color }]} />
            <Text style={[styles.catLabel, { color: colors.foreground }]}>{cat.label}</Text>
            <Text style={[styles.catCount, { color: colors.mutedForeground }]}>{cat.count}</Text>
            {isIOS ? (
              <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
            ) : (
              <Feather name="chevron-right" size={13} color={colors.mutedForeground} />
            )}
          </Pressable>
          <View style={[styles.emptyRow, { borderTopColor: colors.border }]}>
            <Text style={[styles.emptyRowText, { color: colors.mutedForeground }]}>No tasks</Text>
            <Pressable onPress={showComingSoon}>
              <Text style={[styles.addInline, { color: cat.color }]}>+ Add</Text>
            </Pressable>
          </View>
        </View>
      ))}

      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Tasks will sync from AI suggestions, emails, and manual entry.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  addBtnText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  categoryCard: { borderWidth: 1, borderRadius: 14, overflow: "hidden" },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
  },
  catDot: { width: 8, height: 8, borderRadius: 4 },
  catLabel: { flex: 1, fontSize: 15, fontFamily: "Inter_600SemiBold" },
  catCount: { fontSize: 13, fontFamily: "Inter_400Regular" },
  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  emptyRowText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  addInline: { fontSize: 13, fontFamily: "Inter_500Medium" },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18, marginTop: 4 },
});
