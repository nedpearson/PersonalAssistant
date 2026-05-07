import { ScrollView, View, Text, Pressable, StyleSheet, RefreshControl } from "react-native";
import { useState, useCallback } from "react";
import { Stack } from "expo-router";
import { useColors } from "@/hooks/useColors";
import {
  useListSyncActivity,
  useListNotifications,
  useGetSyncStatus,
  useMarkAllNotificationsRead,
  useDismissNotification,
  getListSyncActivityQueryKey,
  getListNotificationsQueryKey,
  getGetSyncStatusQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

function rel(iso?: string | null) {
  if (!iso) return "—";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 60_000) return `${Math.floor(ms / 1000)}s ago`;
  if (ms < 3_600_000) return `${Math.floor(ms / 60_000)}m ago`;
  if (ms < 86_400_000) return `${Math.floor(ms / 3_600_000)}h ago`;
  return new Date(iso).toLocaleString();
}

const SOURCE_LABEL: Record<string, string> = {
  web: "Desktop",
  mobile: "Mobile",
  siri: "Siri",
  google: "Google",
  ai: "AI",
  doordash: "DoorDash",
  system: "System",
};

export default function ActivityScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const { data: status, refetch: refStatus } = useGetSyncStatus({
    query: { refetchInterval: 30_000, queryKey: getGetSyncStatusQueryKey() },
  });
  const { data: notifs, refetch: refNotifs } = useListNotifications(
    { limit: 50 },
    { query: { refetchInterval: 30_000, queryKey: getListNotificationsQueryKey({ limit: 50 }) } },
  );
  const { data: activity, refetch: refActivity } = useListSyncActivity(
    { limit: 50 },
    { query: { refetchInterval: 30_000, queryKey: getListSyncActivityQueryKey({ limit: 50 }) } },
  );
  const markAll = useMarkAllNotificationsRead({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const dismiss = useDismissNotification({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refStatus(), refNotifs(), refActivity()]);
    setRefreshing(false);
  }, [refStatus, refNotifs, refActivity]);

  const items = notifs?.items ?? [];
  const events = activity?.items ?? [];
  const unread = items.filter((n) => !n.readAt).length;

  return (
    <>
      <Stack.Screen options={{ title: "Activity" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={[styles.statusCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.statusLabel, { color: colors.mutedForeground }]}>Synced</Text>
          <Text style={[styles.statusValue, { color: colors.foreground }]}>
            {rel(status?.lastEventAt ?? null)}
          </Text>
          <Text style={[styles.statusSub, { color: colors.mutedForeground }]}>
            {status?.totalEvents ?? 0} events · {Object.entries(status?.perSource ?? {}).map(([s, c]) => `${SOURCE_LABEL[s] ?? s}:${c}`).join(" · ")}
          </Text>
        </View>

        <View style={styles.headerRow}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            Notifications {unread > 0 ? `(${unread})` : ""}
          </Text>
          <Pressable onPress={() => markAll.mutate()} disabled={unread === 0}>
            <Text style={{ color: unread === 0 ? colors.mutedForeground : colors.primary, fontSize: 12 }}>
              Mark all read
            </Text>
          </Pressable>
        </View>
        {items.length === 0 && (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>Nothing yet.</Text>
        )}
        {items.map((n) => (
          <View
            key={n.id}
            style={[
              styles.item,
              { backgroundColor: colors.card, borderColor: colors.border, opacity: n.readAt ? 0.6 : 1 },
            ]}
          >
            <Text style={[styles.itemTag, { color: colors.mutedForeground }]}>
              {n.category.replace(/_/g, " ")}
            </Text>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>{n.title}</Text>
            {n.body ? (
              <Text style={[styles.itemBody, { color: colors.mutedForeground }]}>{n.body}</Text>
            ) : null}
            <View style={styles.itemFooter}>
              <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
                {SOURCE_LABEL[n.source] ?? n.source} · {rel(n.scheduledFor as string | null | undefined)}
              </Text>
              <Pressable onPress={() => dismiss.mutate({ id: n.id })}>
                <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        ))}

        <Text style={[styles.sectionTitle, { color: colors.foreground, marginTop: 16 }]}>
          Recent activity
        </Text>
        {events.length === 0 && (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>No activity.</Text>
        )}
        {events.map((e) => (
          <View
            key={e.id}
            style={[styles.activityRow, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text style={[styles.itemTag, { color: colors.mutedForeground }]}>
              {SOURCE_LABEL[e.source] ?? e.source}
            </Text>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>
              {e.objectType.replace(/_/g, " ")} · {e.operation}
            </Text>
            <Text style={[styles.itemMeta, { color: colors.mutedForeground }]}>
              {rel(e.appliedAt)}
            </Text>
          </View>
        ))}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 110 },
  statusCard: { borderWidth: 1, borderRadius: 12, padding: 12 },
  statusLabel: { fontSize: 11, textTransform: "uppercase", letterSpacing: 0.8 },
  statusValue: { fontSize: 18, fontFamily: "Inter_600SemiBold", marginTop: 2 },
  statusSub: { fontSize: 11, marginTop: 4 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  sectionTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  empty: { fontSize: 12, paddingVertical: 8 },
  item: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 4 },
  itemTag: { fontSize: 10, textTransform: "uppercase", letterSpacing: 0.6 },
  itemTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  itemBody: { fontSize: 12 },
  itemFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 4 },
  itemMeta: { fontSize: 11 },
  activityRow: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 2 },
});
