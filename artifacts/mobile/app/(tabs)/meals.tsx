import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Meal planning will be available in a future update.");
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MEAL_TYPES = ["Breakfast", "Lunch", "Dinner"];

export default function MealsScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Header card */}
      <View style={[styles.headerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={[styles.iconBox, { backgroundColor: "#f9731618" }]}>
            {isIOS ? (
              <SymbolView name="fork.knife" size={20} tintColor="#f97316" />
            ) : (
              <Feather name="coffee" size={18} color="#f97316" />
            )}
          </View>
          <View style={styles.headerText}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]}>Meal Planner</Text>
            <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
              Plan your week and generate grocery lists
            </Text>
          </View>
          <StatusBadge status="coming-soon" />
        </View>
      </View>

      {/* This week */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>This week</Text>
      {DAYS.map((day) => (
        <Pressable
          key={day}
          onPress={showComingSoon}
          style={[styles.dayCard, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <Text style={[styles.dayName, { color: colors.foreground }]}>{day}</Text>
          <View style={styles.mealSlots}>
            {MEAL_TYPES.map((meal) => (
              <View key={meal} style={[styles.mealSlot, { borderColor: colors.border + "80" }]}>
                <Text style={[styles.mealType, { color: colors.mutedForeground }]}>{meal}</Text>
                <Text style={[styles.mealEmpty, { color: colors.mutedForeground }]}>—</Text>
              </View>
            ))}
          </View>
        </Pressable>
      ))}

      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        Tap a day to plan meals. Your grocery list will update automatically.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  headerCard: { borderWidth: 1, borderRadius: 16, padding: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  headerText: { flex: 1 },
  headerTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  headerDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  dayCard: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  dayName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  mealSlots: { flexDirection: "row", gap: 8 },
  mealSlot: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    borderStyle: "dashed",
    alignItems: "center",
  },
  mealType: { fontSize: 10, fontFamily: "Inter_500Medium", marginBottom: 4 },
  mealEmpty: { fontSize: 12, fontFamily: "Inter_400Regular" },
  hint: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
});
