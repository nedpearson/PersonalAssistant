import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";

import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import { useHealthCheck, getHealthCheckQueryKey } from "@workspace/api-client-react";

export default function HomeScreen() {
  const colors = useColors();
  const { user } = useAuth();
  const health = useHealthCheck({
    query: { refetchInterval: 10000, queryKey: getHealthCheckQueryKey() },
  });

  const apiOk = health.data?.status === "ok";
  const isIOS = Platform.OS === "ios";

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Text style={[styles.greeting, { color: colors.mutedForeground }]}>
        Welcome back
      </Text>
      <Text style={[styles.name, { color: colors.foreground }]}>
        {user?.displayName || user?.email || ""}
      </Text>

      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          {isIOS ? (
            <SymbolView name="sparkles" size={20} tintColor={colors.primary} />
          ) : (
            <Feather name="zap" size={20} color={colors.primary} />
          )}
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>
            LifeFlow AI
          </Text>
        </View>
        <Text style={[styles.cardBody, { color: colors.mutedForeground }]}>
          Your personal life-flow assistant. Calendar, email, AI chat, and food delivery — all in one place.
        </Text>
      </View>

      <View style={[styles.statusRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={[styles.dot, { backgroundColor: apiOk ? "#10b981" : colors.mutedForeground }]} />
        <Text style={[styles.statusText, { color: colors.mutedForeground }]}>
          {health.isLoading ? "Connecting to server…" : apiOk ? "Server connected" : "Server unreachable"}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    paddingBottom: 80,
    gap: 16,
  },
  greeting: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    marginBottom: 2,
  },
  name: {
    fontSize: 28,
    fontFamily: "Inter_700Bold",
    marginBottom: 8,
  },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardTitle: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  cardBody: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    lineHeight: 21,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
});
