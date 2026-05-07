import { View, Text, Pressable, ScrollView, StyleSheet, Linking, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useColors } from "@/hooks/useColors";

type FeatherIconName = React.ComponentProps<typeof Feather>["name"];

const SECTIONS = [
  {
    id: "tasks",
    label: "Tasks",
    desc: "To-dos & reminders",
    icon: "check-square" as FeatherIconName,
    sfSymbol: "checklist",
    route: "/(tabs)/tasks",
    color: "#f59e0b",
    comingSoon: false,
  },
  {
    id: "meals",
    label: "Meals",
    desc: "Meal planning",
    icon: "coffee" as FeatherIconName,
    sfSymbol: "fork.knife",
    route: "/(tabs)/meals",
    color: "#f97316",
    comingSoon: false,
  },
  {
    id: "pantry",
    label: "Pantry",
    desc: "Items & staples",
    icon: "package" as FeatherIconName,
    sfSymbol: "shippingbox",
    route: "/pantry",
    color: "#0ea5e9",
    comingSoon: false,
  },
  {
    id: "fridge-scanner",
    label: "Fridge Scanner",
    desc: "AI photo scan",
    icon: "camera" as FeatherIconName,
    sfSymbol: "camera.viewfinder",
    route: "/fridge-scanner",
    color: "#14b8a6",
    comingSoon: false,
  },
  {
    id: "doordash",
    label: "DoorDash",
    desc: "Open DoorDash app",
    icon: "truck" as FeatherIconName,
    sfSymbol: "car.2",
    route: "/(tabs)/doordash",
    externalUrl: "https://www.doordash.com/",
    externalAppScheme: "doordash://",
    color: "#ef4444",
    comingSoon: false,
  },
  {
    id: "email",
    label: "Gmail",
    desc: "Open Gmail app",
    icon: "mail" as FeatherIconName,
    sfSymbol: "envelope",
    route: "/(tabs)/email",
    externalUrl: "https://mail.google.com/",
    externalAppScheme: "googlegmail://",
    color: "#3b82f6",
    comingSoon: false,
  },
  {
    id: "notes",
    label: "Notes",
    desc: "Open Notes app",
    icon: "file-text" as FeatherIconName,
    sfSymbol: "note.text",
    route: "/(tabs)/notes",
    externalUrl: "https://www.icloud.com/notes",
    externalAppScheme: "mobilenotes://",
    color: "#6b7280",
    comingSoon: false,
  },
  {
    id: "family",
    label: "Family",
    desc: "Shared schedules",
    icon: "users" as FeatherIconName,
    sfSymbol: "person.2",
    route: "/(tabs)/family",
    color: "#8b5cf6",
    comingSoon: false,
  },
  {
    id: "activity",
    label: "Activity",
    desc: "Notifications & sync",
    icon: "activity" as FeatherIconName,
    sfSymbol: "bell.badge",
    route: "/activity",
    color: "#10b981",
    comingSoon: false,
  },
  {
    id: "ai",
    label: "AI Inbox",
    desc: "Chat & suggestions",
    icon: "cpu" as FeatherIconName,
    sfSymbol: "sparkles",
    route: "/(tabs)/ai",
    color: "#6366f1",
    comingSoon: false,
  },
  {
    id: "timeline",
    label: "Timeline",
    desc: "Next 24 hours",
    icon: "clock" as FeatherIconName,
    sfSymbol: "clock",
    route: "/timeline",
    color: "#0ea5e9",
    comingSoon: false,
  },
  {
    id: "predictions",
    label: "Predictions",
    desc: "Proactive suggestions",
    icon: "zap" as FeatherIconName,
    sfSymbol: "bolt",
    route: "/predictions",
    color: "#a855f7",
    comingSoon: false,
  },
  {
    id: "memory",
    label: "Memory",
    desc: "What LifeFlow remembers",
    icon: "cpu" as FeatherIconName,
    sfSymbol: "brain.head.profile",
    route: "/memory",
    color: "#14b8a6",
    comingSoon: false,
  },
  {
    id: "account",
    label: "Settings",
    desc: "Account & preferences",
    icon: "settings" as FeatherIconName,
    sfSymbol: "gear",
    route: "/(tabs)/account",
    color: "#6b7280",
    comingSoon: false,
  },
];

export default function MoreScreen() {
  const colors = useColors();
  const { user } = useAuth();
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
    >
      {/* User row */}
      <Pressable
        onPress={() => router.navigate("/(tabs)/account")}
        style={[styles.userRow, { backgroundColor: colors.card, borderColor: colors.border }]}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primary + "20" }]}>
          <Text style={[styles.avatarText, { color: colors.primary }]}>
            {(user?.displayName || user?.email || "?")[0]?.toUpperCase()}
          </Text>
        </View>
        <View style={styles.userInfo}>
          <Text style={[styles.userName, { color: colors.foreground }]}>
            {user?.displayName || user?.email}
          </Text>
          <Text style={[styles.userSub, { color: colors.mutedForeground }]}>View account & settings</Text>
        </View>
        {isIOS ? (
          <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
        ) : (
          <Feather name="chevron-right" size={14} color={colors.mutedForeground} />
        )}
      </Pressable>

      {/* Section grid */}
      <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>Features</Text>
      <View style={styles.grid}>
        {SECTIONS.filter((s) => s.id !== "account").map((section) => (
          <Pressable
            key={section.id}
            onPress={async () => {
              const externalAppScheme = (section as { externalAppScheme?: string }).externalAppScheme;
              const externalUrl = (section as { externalUrl?: string }).externalUrl;
              if (externalUrl) {
                if (Platform.OS === "web") {
                  if (typeof window !== "undefined") {
                    window.open(externalUrl, "_blank", "noopener,noreferrer");
                  }
                  return;
                }
                if (externalAppScheme) {
                  try {
                    await Linking.openURL(externalAppScheme);
                    return;
                  } catch {
                    /* app not installed — fall back to web URL */
                  }
                }
                try {
                  await Linking.openURL(externalUrl);
                } catch {
                  Alert.alert(
                    `Couldn't open ${section.label}`,
                    `Please install the ${section.label} app or try again.`,
                  );
                }
                return;
              }
              router.navigate(section.route as Parameters<typeof router.navigate>[0]);
            }}
            style={[styles.gridItem, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <View style={[styles.iconBox, { backgroundColor: section.color + "18" }]}>
              {isIOS ? (
                <SymbolView name={section.sfSymbol as any} size={20} tintColor={section.color} />
              ) : (
                <Feather name={section.icon} size={18} color={section.color} />
              )}
            </View>
            <Text style={[styles.gridLabel, { color: colors.foreground }]}>{section.label}</Text>
            <Text style={[styles.gridDesc, { color: colors.mutedForeground }]} numberOfLines={1}>
              {section.desc}
            </Text>
            {section.comingSoon && (
              <View style={styles.soonBadge}>
                <Text style={styles.soonText}>Soon</Text>
              </View>
            )}
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 16, fontFamily: "Inter_700Bold" },
  userInfo: { flex: 1 },
  userName: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  userSub: { fontSize: 12, fontFamily: "Inter_400Regular" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  gridItem: {
    width: "47%",
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 6,
    position: "relative",
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  gridLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  gridDesc: { fontSize: 11, fontFamily: "Inter_400Regular" },
  soonBadge: {
    position: "absolute",
    top: 10,
    right: 10,
    backgroundColor: "#ede9fe",
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  soonText: { fontSize: 9, fontFamily: "Inter_600SemiBold", color: "#7c3aed" },
});
