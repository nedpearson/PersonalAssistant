import { View, Text, Pressable, ScrollView, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Family features will be available in a future update.");
}

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

const SHARED_FEATURES = [
  { icon: "calendar" as FeatherIconName, sf: "calendar", label: "Shared calendar", desc: "Everyone's schedule in one view" },
  { icon: "shopping-cart" as FeatherIconName, sf: "cart", label: "Grocery list", desc: "Collaborate on shopping in real time" },
  { icon: "check-square" as FeatherIconName, sf: "checklist", label: "Family tasks", desc: "Assign tasks to family members" },
];

export default function FamilyScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* Members card */}
      <View style={[styles.membersCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.membersHeader}>
          <Text style={[styles.membersTitle, { color: colors.foreground }]}>Family members</Text>
          <Text style={[styles.membersCount, { color: colors.mutedForeground }]}>0 members</Text>
        </View>

        <View style={[styles.emptyMembers, { borderColor: colors.border }]}>
          <View style={[styles.emptyIcon, { backgroundColor: "#8b5cf618" }]}>
            {isIOS ? (
              <SymbolView name="person.2" size={28} tintColor="#8b5cf6" />
            ) : (
              <Feather name="users" size={26} color="#8b5cf6" />
            )}
          </View>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No family members yet</Text>
          <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
            Invite family members to share your calendar, grocery lists, and tasks.
          </Text>
        </View>

        <Pressable
          onPress={showComingSoon}
          style={[styles.inviteBtn, { borderColor: "#8b5cf6" }]}
        >
          {isIOS ? (
            <SymbolView name="person.badge.plus" size={16} tintColor="#8b5cf6" />
          ) : (
            <Feather name="user-plus" size={15} color="#8b5cf6" />
          )}
          <Text style={[styles.inviteBtnText, { color: "#8b5cf6" }]}>Invite by email</Text>
          <StatusBadge status="coming-soon" style={{ marginLeft: "auto" }} />
        </Pressable>
      </View>

      {/* What you can share */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>What you can share</Text>
      {SHARED_FEATURES.map((feat) => (
        <Pressable
          key={feat.label}
          onPress={showComingSoon}
          style={[styles.featureRow, { backgroundColor: colors.card, borderColor: colors.border }]}
        >
          <View style={[styles.featIcon, { backgroundColor: "#8b5cf618" }]}>
            {isIOS ? (
              <SymbolView name={feat.sf as any} size={16} tintColor="#8b5cf6" />
            ) : (
              <Feather name={feat.icon} size={15} color="#8b5cf6" />
            )}
          </View>
          <View style={styles.featContent}>
            <Text style={[styles.featLabel, { color: colors.foreground }]}>{feat.label}</Text>
            <Text style={[styles.featDesc, { color: colors.mutedForeground }]}>{feat.desc}</Text>
          </View>
          {isIOS ? (
            <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
          ) : (
            <Feather name="chevron-right" size={13} color={colors.mutedForeground} />
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  membersCard: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 14 },
  membersHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  membersTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  membersCount: { fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyMembers: {
    borderWidth: 1,
    borderRadius: 12,
    borderStyle: "dashed",
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginTop: 4 },
  emptyDesc: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
  inviteBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  inviteBtnText: { fontSize: 13, fontFamily: "Inter_500Medium" },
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
  featIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  featContent: { flex: 1 },
  featLabel: { fontSize: 14, fontFamily: "Inter_500Medium", marginBottom: 2 },
  featDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
});
