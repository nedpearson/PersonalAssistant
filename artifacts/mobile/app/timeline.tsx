import { ScrollView, View, Text, StyleSheet, RefreshControl } from "react-native";
import { useState, useCallback, useMemo } from "react";
import { Stack } from "expo-router";
import { useColors } from "@/hooks/useColors";
import {
  useGetTimeline,
  useGetTimelineConflicts,
  getGetTimelineQueryKey,
  getGetTimelineConflictsQueryKey,
} from "@workspace/api-client-react";

const KIND_COLOR: Record<string, string> = {
  event: "#6366f1",
  task: "#f59e0b",
  reminder: "#10b981",
  alarm: "#ef4444",
  timer: "#8b5cf6",
  doordash_draft: "#f97316",
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function TimelineScreen() {
  const colors = useColors();
  const [refreshing, setRefreshing] = useState(false);

  const range = useMemo(() => {
    const from = new Date().toISOString();
    const to = new Date(Date.now() + 24 * 3600_000).toISOString();
    return { from, to };
  }, []);

  const { data: timeline, refetch: refTimeline } = useGetTimeline(range, {
    query: { refetchInterval: 60_000, queryKey: getGetTimelineQueryKey(range) },
  });
  const { data: conflicts, refetch: refConflicts } = useGetTimelineConflicts(range, {
    query: { refetchInterval: 60_000, queryKey: getGetTimelineConflictsQueryKey(range) },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refTimeline(), refConflicts()]);
    setRefreshing(false);
  }, [refTimeline, refConflicts]);

  const items = timeline?.items ?? [];
  const conflictPairs = conflicts?.conflicts ?? [];
  const conflictIds = new Set<string>(
    conflictPairs.flatMap((p) => [p.a.id, p.b.id].filter((x): x is string => !!x)),
  );

  return (
    <>
      <Stack.Screen options={{ title: "Timeline" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          Next 24 hours · {items.length} items
        </Text>
        {conflictPairs.length > 0 && (
          <View style={[styles.warnBox]}>
            <Text style={styles.warnText}>
              {conflictPairs.length} scheduling conflict
              {conflictPairs.length === 1 ? "" : "s"} detected
            </Text>
          </View>
        )}
        {items.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              Nothing scheduled in the next 24 hours.
            </Text>
          </View>
        ) : (
          items.map((it) => (
            <View
              key={`${it.kind}:${it.id}`}
              style={[
                styles.item,
                {
                  backgroundColor: colors.card,
                  borderColor: conflictIds.has(it.id) ? "#f59e0b" : colors.border,
                },
              ]}
            >
              <View style={[styles.kindDot, { backgroundColor: KIND_COLOR[it.kind] ?? "#71717a" }]} />
              <View style={styles.itemBody}>
                <Text style={[styles.itemTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {it.title}
                </Text>
                <Text style={[styles.itemMeta, { color: colors.mutedForeground }]} numberOfLines={1}>
                  {fmtTime(it.at)} · {it.kind.replace(/_/g, " ")}
                </Text>
                {it.subtitle && (
                  <Text style={[styles.itemSub, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {it.subtitle}
                  </Text>
                )}
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 110 },
  subtitle: { fontSize: 12, fontFamily: "Inter_500Medium" },
  warnBox: {
    backgroundColor: "#fef3c7",
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: "#fcd34d",
  },
  warnText: { color: "#92400e", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  emptyCard: { borderWidth: 1, borderRadius: 14, padding: 24, alignItems: "center" },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular" },
  item: {
    flexDirection: "row",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    alignItems: "center",
  },
  kindDot: { width: 8, height: 8, borderRadius: 4 },
  itemBody: { flex: 1, minWidth: 0 },
  itemTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  itemMeta: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  itemSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
});
