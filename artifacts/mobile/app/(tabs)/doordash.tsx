import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "DoorDash integration will be available in a future update.");
}

const FEATURES = [
  { icon: "shopping-cart" as const, sf: "cart", label: "Order from grocery list", desc: "Auto-order missing ingredients" },
  { icon: "map-pin" as const, sf: "mappin", label: "Saved addresses", desc: "Home, work, and more" },
  { icon: "clock" as const, sf: "clock", label: "Scheduled delivery", desc: "Plan ahead for the week" },
];

export default function DoorDashScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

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
              Order from your grocery list and meal plan
            </Text>
          </View>
          <StatusBadge status="coming-soon" />
        </View>

        <Pressable
          onPress={showComingSoon}
          style={styles.connectBtn}
        >
          <Text style={styles.connectBtnText}>Connect DoorDash</Text>
        </Pressable>
      </View>

      {/* Features */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Features</Text>
      {FEATURES.map((feat) => (
        <Pressable
          key={feat.label}
          onPress={showComingSoon}
          style={[styles.featureRow, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.featureIcon, { backgroundColor: "#ef444415" }]}>
            {isIOS ? (
              <SymbolView name={feat.sf as any} size={18} tintColor="#ef4444" />
            ) : (
              <Feather name={feat.icon} size={16} color="#ef4444" />
            )}
          </View>
          <View style={styles.featureContent}>
            <Text style={[styles.featureLabel, { color: colors.foreground }]}>{feat.label}</Text>
            <Text style={[styles.featureDesc, { color: colors.mutedForeground }]}>{feat.desc}</Text>
          </View>
          {isIOS ? (
            <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
          ) : (
            <Feather name="chevron-right" size={13} color={colors.mutedForeground} />
          )}
        </Pressable>
      ))}

      {/* Recent orders */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Recent orders</Text>
      <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
          No orders yet. Connect your DoorDash account to get started.
        </Text>
      </View>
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
  connectBtn: {
    backgroundColor: "#ef4444",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  connectBtnText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  featureIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  featureContent: { flex: 1 },
  featureLabel: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 2 },
  featureDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyCard: { borderWidth: 1, borderRadius: 12, padding: 16 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 20 },
});
