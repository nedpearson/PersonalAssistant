import { View, Text, Pressable, StyleSheet, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { useColors } from "@/hooks/useColors";
import { StatusBadge } from "@/components/StatusBadge";

function showComingSoon() {
  Alert.alert("Coming soon", "Voice input will be available in a future update.");
}

export default function VoiceScreen() {
  const colors = useColors();
  const isIOS = Platform.OS === "ios";

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <Pressable onPress={showComingSoon} style={[styles.micButton, { borderColor: colors.primary + "40", backgroundColor: colors.primary + "10" }]}>
          <View style={[styles.micInner, { backgroundColor: colors.primary + "20" }]}>
            {isIOS ? (
              <SymbolView name="mic.fill" size={48} tintColor={colors.primary} />
            ) : (
              <Feather name="mic" size={48} color={colors.primary} />
            )}
          </View>
        </Pressable>

        <Text style={[styles.title, { color: colors.foreground }]}>Voice Input</Text>
        <Text style={[styles.desc, { color: colors.mutedForeground }]}>
          Dictate tasks, notes, and reminders. Your voice will be transcribed and organized automatically.
        </Text>

        <View style={styles.badgeRow}>
          <StatusBadge status="coming-soon" />
        </View>

        <View style={styles.features}>
          {[
            { icon: "edit-3" as const, sf: "pencil.and.list.clipboard", label: "Auto-transcription", desc: "Convert speech to organized notes" },
            { icon: "check-square" as const, sf: "checklist", label: "Create tasks", desc: "Say 'remind me to...' to add tasks" },
            { icon: "cpu" as const, sf: "sparkles", label: "AI processing", desc: "Intelligent extraction of key items" },
          ].map((feat) => (
            <Pressable
              key={feat.label}
              onPress={showComingSoon}
              style={[styles.featureRow, { borderColor: colors.border }]}
            >
              <View style={[styles.featureIcon, { backgroundColor: colors.primary + "12" }]}>
                {isIOS ? (
                  <SymbolView name={feat.sf as any} size={16} tintColor={colors.primary} />
                ) : (
                  <Feather name={feat.icon} size={15} color={colors.primary} />
                )}
              </View>
              <View style={styles.featureText}>
                <Text style={[styles.featureLabel, { color: colors.foreground }]}>{feat.label}</Text>
                <Text style={[styles.featureDesc, { color: colors.mutedForeground }]}>{feat.desc}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, alignItems: "center", padding: 32, paddingTop: 48, gap: 16 },
  micButton: {
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  micInner: {
    width: 110,
    height: 110,
    borderRadius: 55,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 22, fontFamily: "Inter_700Bold", marginTop: 4 },
  desc: { fontSize: 14, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 21, maxWidth: 280 },
  badgeRow: { marginBottom: 4 },
  features: { width: "100%", gap: 8 },
  featureRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  featureIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  featureText: { flex: 1 },
  featureLabel: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  featureDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
});
