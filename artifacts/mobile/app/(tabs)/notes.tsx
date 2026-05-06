import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Notes will be available in a future update.");
}

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

const CATEGORIES = [
  { label: "AI Summaries", icon: "cpu" as FeatherIconName, sf: "sparkles", color: "#6366f1", count: 0 },
  { label: "Email Digests", icon: "mail" as FeatherIconName, sf: "envelope", color: "#3b82f6", count: 0 },
  { label: "Voice Notes", icon: "mic" as FeatherIconName, sf: "mic", color: "#8b5cf6", count: 0 },
  { label: "Manual Notes", icon: "edit-3" as FeatherIconName, sf: "pencil", color: "#6b7280", count: 0 },
];

export default function NotesScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Search bar (disabled) */}
      <Pressable
        onPress={showComingSoon}
        style={[styles.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        {isIOS ? (
          <SymbolView name="magnifyingglass" size={14} tintColor={colors.mutedForeground} />
        ) : (
          <Feather name="search" size={14} color={colors.mutedForeground} />
        )}
        <Text style={[styles.searchPlaceholder, { color: colors.mutedForeground }]}>Search notes…</Text>
        <StatusBadge status="coming-soon" style={{ marginLeft: "auto" }} />
      </Pressable>

      {/* Add note button */}
      <Pressable
        onPress={showComingSoon}
        style={[styles.addBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        {isIOS ? (
          <SymbolView name="square.and.pencil" size={16} tintColor={colors.primary} />
        ) : (
          <Feather name="edit-3" size={15} color={colors.primary} />
        )}
        <Text style={[styles.addBtnText, { color: colors.primary }]}>New note</Text>
      </Pressable>

      {/* Categories */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Categories</Text>
      {CATEGORIES.map((cat) => (
        <Pressable
          key={cat.label}
          onPress={showComingSoon}
          style={[styles.categoryRow, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.catIcon, { backgroundColor: cat.color + "18" }]}>
            {isIOS ? (
              <SymbolView name={cat.sf as any} size={16} tintColor={cat.color} />
            ) : (
              <Feather name={cat.icon} size={15} color={cat.color} />
            )}
          </View>
          <Text style={[styles.catLabel, { color: colors.foreground }]}>{cat.label}</Text>
          <Text style={[styles.catCount, { color: colors.mutedForeground }]}>{cat.count}</Text>
          {isIOS ? (
            <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
          ) : (
            <Feather name="chevron-right" size={13} color={colors.mutedForeground} />
          )}
        </Pressable>
      ))}

      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Notes will be generated from AI conversations, emails, and voice input.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  searchPlaceholder: { fontSize: 13, fontFamily: "Inter_400Regular", flex: 1 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  addBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  catIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  catLabel: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  catCount: { fontSize: 13, fontFamily: "Inter_400Regular", marginRight: 4 },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18, marginTop: 6 },
});
