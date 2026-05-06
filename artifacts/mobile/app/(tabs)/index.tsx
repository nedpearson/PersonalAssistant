import { ScrollView, StyleSheet, Text, View } from "react-native";

import { useColors } from "@/hooks/useColors";
import {
  useHealthCheck,
  useGetSystemInfo,
  getHealthCheckQueryKey,
  getGetSystemInfoQueryKey,
} from "@workspace/api-client-react";

function StatusDot({ ok, color }: { ok: boolean; color: string }) {
  return (
    <View
      style={{
        width: 8,
        height: 8,
        borderRadius: 4,
        backgroundColor: ok ? "#10b981" : color,
      }}
    />
  );
}

export default function HomeScreen() {
  const colors = useColors();
  const health = useHealthCheck({
    query: { refetchInterval: 5000, queryKey: getHealthCheckQueryKey() },
  });
  const info = useGetSystemInfo({
    query: { queryKey: getGetSystemInfoQueryKey() },
  });

  const ok = health.data?.status === "ok";
  const integrations = info.data?.integrations;

  const integrationRows: Array<[string, boolean | undefined]> = [
    ["Database", integrations?.database],
    ["Google", integrations?.google],
    ["AI", integrations?.ai],
    ["DoorDash", integrations?.doordash],
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>
        {info.data?.name ?? "LifeFlow AI"}
      </Text>
      <Text style={[styles.title, { color: colors.foreground }]}>
        Platform status
      </Text>
      <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
        Synced web and mobile clients backed by a shared API.
      </Text>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.row}>
          <StatusDot ok={ok} color={colors.mutedForeground} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              API server
            </Text>
            <Text style={[styles.rowSub, { color: colors.mutedForeground }]}>
              {health.isLoading
                ? "Checking…"
                : ok
                  ? `Healthy · uptime ${Math.round(health.data?.uptimeSeconds ?? 0)}s`
                  : "Unreachable"}
            </Text>
          </View>
        </View>
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.rowTitle, { color: colors.foreground }]}>
            Integrations
          </Text>
          <Text style={[styles.rowSub, { color: colors.mutedForeground }]}>
            {info.data?.environment ?? "—"}
          </Text>
        </View>
        {integrationRows.map(([label, configured]) => (
          <View key={label} style={[styles.row, styles.integrationRow]}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>
              {label}
            </Text>
            <View style={styles.rowEnd}>
              <StatusDot
                ok={!!configured}
                color={colors.mutedForeground}
              />
              <Text style={[styles.rowSub, { color: colors.mutedForeground }]}>
                {configured ? "configured" : "not configured"}
              </Text>
            </View>
          </View>
        ))}
      </View>

      <Text style={[styles.footer, { color: colors.mutedForeground }]}>
        Set credentials in .env (see .env.example) to enable each integration.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 60,
    gap: 12,
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: 1.5,
    textTransform: "uppercase",
    fontFamily: "Inter_500Medium",
  },
  title: {
    fontSize: 26,
    fontFamily: "Inter_700Bold",
    marginTop: 4,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    marginBottom: 12,
  },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  integrationRow: {
    justifyContent: "space-between",
  },
  rowEnd: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rowTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  rowSub: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 2,
  },
  footer: {
    fontSize: 12,
    marginTop: 8,
  },
});
