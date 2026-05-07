import { ScrollView, View, Text, Pressable, StyleSheet, RefreshControl, Alert } from "react-native";
import { useState, useCallback } from "react";
import { Stack } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListActivePredictions,
  useDismissPrediction,
  useRunOrchestratorSituation,
  getListActivePredictionsQueryKey,
} from "@workspace/api-client-react";

const SEVERITY_COLOR: Record<string, string> = {
  info: "#71717a",
  warning: "#f59e0b",
  alert: "#ef4444",
};

export default function PredictionsScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  const { data, refetch } = useListActivePredictions(
    {},
    {
      query: {
        refetchInterval: 60_000,
        queryKey: getListActivePredictionsQueryKey(),
      },
    },
  );
  const dismiss = useDismissPrediction({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const runSituation = useRunOrchestratorSituation({
    mutation: {
      onSuccess: (res) => {
        Alert.alert("Your situation", res.spokenReply ?? "No update.");
        qc.invalidateQueries();
      },
      onError: () => Alert.alert("Couldn't run", "Try again in a moment."),
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const items = data?.items ?? [];

  return (
    <>
      <Stack.Screen options={{ title: "Predictions" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Pressable
          onPress={() => runSituation.mutate({ data: { trigger: "whats_my_situation" } })}
          disabled={runSituation.isPending}
          style={[styles.cta, { opacity: runSituation.isPending ? 0.6 : 1 }]}
        >
          <Feather name="compass" size={16} color="#fff" />
          <Text style={styles.ctaText}>What's my situation?</Text>
        </Pressable>

        {items.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              All quiet for now.
            </Text>
          </View>
        ) : (
          items.map((p) => (
            <View
              key={p.id}
              style={[styles.item, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={[styles.sev, { backgroundColor: SEVERITY_COLOR[p.severity] ?? "#71717a" }]} />
              <View style={styles.itemBody}>
                <Text style={[styles.itemTitle, { color: colors.foreground }]}>{p.title}</Text>
                {p.body && (
                  <Text style={[styles.itemBodyText, { color: colors.mutedForeground }]}>{p.body}</Text>
                )}
                <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
                  {p.kind.replace(/_/g, " ")}
                </Text>
              </View>
              <Pressable
                onPress={() => dismiss.mutate({ id: p.id })}
                hitSlop={10}
                style={styles.dismissBtn}
              >
                <Feather name="x" size={16} color={colors.mutedForeground} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 110 },
  cta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#4f46e5",
    paddingVertical: 12,
    borderRadius: 12,
  },
  ctaText: { color: "#fff", fontSize: 14, fontFamily: "Inter_600SemiBold" },
  emptyCard: { borderWidth: 1, borderRadius: 14, padding: 24, alignItems: "center" },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  item: {
    flexDirection: "row",
    gap: 10,
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  sev: { width: 4, alignSelf: "stretch", borderRadius: 2 },
  itemBody: { flex: 1, minWidth: 0 },
  itemTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  itemBodyText: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 3 },
  itemMeta: { fontSize: 10, fontFamily: "Inter_500Medium", marginTop: 4, textTransform: "uppercase" },
  dismissBtn: { padding: 4 },
});
