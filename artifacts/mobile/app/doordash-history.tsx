import { useMemo, useState, useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Linking,
  Platform,
} from "react-native";
import { Stack, router } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListDoorDashOrderHistory,
  getListDoorDashOrderHistoryQueryKey,
  useReorderLastDoorDash,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { SkippedStaplesChips } from "@/components/SkippedStaplesChips";

const VERTICAL_LABEL: Record<string, string> = {
  restaurant: "Restaurant",
  grocery: "Grocery",
  convenience: "Convenience",
  retail: "Retail",
  pharmacy: "Pharmacy",
  household: "Household",
  unknown: "Other",
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  if (Number.isNaN(diff)) return dateStr;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function DoorDashHistoryScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const reorderMutation = useReorderLastDoorDash();

  const queryKey = getListDoorDashOrderHistoryQueryKey({ limit: 200 });
  const { data, isLoading, error, refetch } = useListDoorDashOrderHistory(
    { limit: 200 },
    { query: { queryKey } },
  );

  const orders = data?.orders ?? [];
  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => (o.merchantName ?? "").toLowerCase().includes(q));
  }, [orders, filter]);

  const totalSpentCents = useMemo(
    () =>
      filtered.reduce(
        (sum, o) => (typeof o.totalCents === "number" ? sum + o.totalCents : sum),
        0,
      ),
    [filtered],
  );
  const countedOrders = useMemo(
    () => filtered.filter((o) => typeof o.totalCents === "number").length,
    [filtered],
  );

  const monthlyBreakdown = useMemo(() => {
    const buckets = new Map<string, { label: string; cents: number; sortKey: string }>();
    for (const o of filtered) {
      if (typeof o.totalCents !== "number") continue;
      const d = new Date(o.placedAt);
      if (Number.isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleString("en-US", { month: "short", year: "numeric" });
      const existing = buckets.get(sortKey);
      if (existing) {
        existing.cents += o.totalCents;
      } else {
        buckets.set(sortKey, { label, cents: o.totalCents, sortKey });
      }
    }
    return Array.from(buckets.values()).sort((a, b) =>
      a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0,
    );
  }, [filtered]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const refreshOrders = useCallback(async () => {
    await qc.invalidateQueries({ queryKey });
  }, [qc, queryKey]);

  const performReorder = useCallback(
    async (sourceDraftId: string) => {
      if (reorderingId) return;
      // Open a placeholder window synchronously on web so popup blockers
      // and iframe sandboxes don't suppress the navigation after the
      // async mutation resolves.
      let placeholder: Window | null = null;
      if (Platform.OS === "web" && typeof window !== "undefined") {
        try {
          placeholder = window.open("", "_blank", "noopener,noreferrer");
        } catch {
          placeholder = null;
        }
      }
      setReorderingId(sourceDraftId);
      try {
        const result = await reorderMutation.mutateAsync({
          data: { draftId: sourceDraftId },
        });
        await qc.invalidateQueries({ queryKey });
        Alert.alert("New draft created", "Opening DoorDash…");
        if (result?.deepLinkUrl) {
          if (Platform.OS === "web") {
            if (placeholder && !placeholder.closed) {
              try {
                placeholder.location.href = result.deepLinkUrl;
              } catch {
                if (typeof window !== "undefined") {
                  window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
                }
              }
            } else if (typeof window !== "undefined") {
              window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
            }
          } else {
            try {
              await Linking.openURL(result.deepLinkUrl);
            } catch {
              /* deep link may not be installed; draft still exists */
            }
          }
        } else if (placeholder && !placeholder.closed) {
          try {
            placeholder.close();
          } catch {
            /* ignore */
          }
        }
      } catch {
        if (placeholder && !placeholder.closed) {
          try {
            placeholder.close();
          } catch {
            /* ignore */
          }
        }
        Alert.alert("Couldn't reorder", "Please try again.");
      } finally {
        setReorderingId(null);
      }
    },
    [reorderingId, reorderMutation, qc, queryKey],
  );

  const handleReorder = useCallback(
    (sourceDraftId: string, merchant: string, totalLabel: string | null) => {
      if (reorderingId) return;
      Alert.alert(
        `Send the same order to ${merchant} again?`,
        `We'll create a new draft with the same items${
          totalLabel ? ` (${totalLabel} last time)` : ""
        } and open DoorDash.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Reorder",
            onPress: () => {
              void performReorder(sourceDraftId);
            },
          },
        ],
      );
    },
    [reorderingId, performReorder],
  );

  return (
    <>
      <Stack.Screen options={{ title: "All past orders" }} />
      {countedOrders > 0 && (
        <View
          style={[
            styles.totalBar,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          testID="order-history-total-spent"
        >
          <Text style={[styles.totalLabel, { color: colors.mutedForeground }]}>
            Total spent
          </Text>
          <View style={styles.totalRight}>
            <Text style={[styles.totalAmount, { color: colors.foreground }]}>
              ${(totalSpentCents / 100).toFixed(2)}
            </Text>
            <Text style={[styles.totalSub, { color: colors.mutedForeground }]}>
              across {countedOrders} order{countedOrders !== 1 ? "s" : ""}
            </Text>
          </View>
        </View>
      )}
      {monthlyBreakdown.length > 0 && (
        <View
          style={[
            styles.monthlyBar,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
          testID="order-history-monthly-breakdown"
        >
          <Text style={[styles.monthlyHeading, { color: colors.mutedForeground }]}>
            By month
          </Text>
          {monthlyBreakdown.map((m) => (
            <View
              key={m.sortKey}
              style={styles.monthlyRow}
              testID={`order-history-month-${m.sortKey}`}
            >
              <Text style={[styles.monthlyLabel, { color: colors.mutedForeground }]}>
                {m.label}
              </Text>
              <Text style={[styles.monthlyAmount, { color: colors.foreground }]}>
                ${(m.cents / 100).toFixed(2)}
              </Text>
            </View>
          ))}
        </View>
      )}
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View
          style={[
            styles.filterRow,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <Feather name="search" size={14} color={colors.mutedForeground} />
          <TextInput
            value={filter}
            onChangeText={setFilter}
            placeholder="Filter by merchant…"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.filterInput, { color: colors.foreground }]}
            testID="order-history-merchant-filter"
          />
          {filter.length > 0 && (
            <Pressable onPress={() => setFilter("")} hitSlop={8}>
              <Text style={[styles.clearText, { color: colors.mutedForeground }]}>
                Clear
              </Text>
            </Pressable>
          )}
        </View>

        {isLoading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color="#ef4444" />
          </View>
        ) : error ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: "#b91c1c" }]}>
              Couldn't load order history.
            </Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyBox}>
            <Feather name="shopping-bag" size={26} color={colors.mutedForeground} />
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              {orders.length === 0 ? "No past orders yet" : "No orders match that merchant"}
            </Text>
          </View>
        ) : (
          filtered.map((o) => {
            const merchant = o.merchantName ?? "DoorDash";
            const verticalLabel =
              o.vertical && VERTICAL_LABEL[o.vertical]
                ? VERTICAL_LABEL[o.vertical]
                : o.vertical ?? null;
            const totalLabel =
              typeof o.totalCents === "number"
                ? `$${(o.totalCents / 100).toFixed(2)}`
                : null;
            const isReordering = reorderingId === o.draftId;
            return (
              <View
                key={o.id}
                testID={`order-history-row-${o.id}`}
                style={[
                  styles.row,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={styles.rowHeader}>
                  <Text
                    style={[styles.merchant, { color: colors.foreground }]}
                    numberOfLines={1}
                  >
                    {merchant}
                  </Text>
                  {totalLabel && (
                    <Text
                      style={[styles.total, { color: colors.foreground }]}
                      testID={`order-history-total-${o.id}`}
                    >
                      {totalLabel}
                    </Text>
                  )}
                  <Text style={[styles.time, { color: colors.mutedForeground }]}>
                    {timeAgo(o.placedAt)}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  {verticalLabel && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{verticalLabel}</Text>
                    </View>
                  )}
                  {o.orderStatus && o.orderStatus !== "handed_off" && (
                    <Text style={[styles.status, { color: colors.mutedForeground }]}>
                      {o.orderStatus}
                    </Text>
                  )}
                </View>
                {o.draftId && (
                  <View style={styles.actionsRow}>
                    <Pressable
                      testID={`order-history-reorder-${o.id}`}
                      onPress={() => handleReorder(o.draftId!, merchant, totalLabel)}
                      disabled={isReordering || reorderingId !== null}
                      style={({ pressed }) => [
                        styles.reorderBtn,
                        (isReordering || reorderingId !== null) && { opacity: 0.6 },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      {isReordering ? (
                        <ActivityIndicator size="small" color="#ef4444" />
                      ) : (
                        <Feather name="refresh-cw" size={12} color="#ef4444" />
                      )}
                      <Text style={styles.reorderBtnText}>
                        {isReordering ? "Reordering…" : "Reorder"}
                      </Text>
                    </Pressable>
                    <Pressable
                      testID={`order-history-view-draft-${o.id}`}
                      onPress={() => router.push(`/doordash-draft/${o.draftId}`)}
                      hitSlop={6}
                    >
                      <Text style={styles.draftLink}>View draft →</Text>
                    </Pressable>
                  </View>
                )}
                {o.draftId && o.skippedStaples.length > 0 && (
                  <SkippedStaplesChips
                    draftId={o.draftId}
                    skippedStaples={o.skippedStaples}
                    onChanged={refreshOrders}
                  />
                )}
              </View>
            );
          })
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10, paddingBottom: 40 },
  totalBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  totalLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  totalRight: { alignItems: "flex-end" },
  totalAmount: { fontSize: 18, fontFamily: "Inter_600SemiBold" },
  totalSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  monthlyBar: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 4,
  },
  monthlyHeading: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  monthlyRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  monthlyLabel: { fontSize: 12, fontFamily: "Inter_400Regular" },
  monthlyAmount: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filterInput: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", padding: 0 },
  clearText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  emptyBox: { padding: 32, alignItems: "center", gap: 10 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },
  row: { borderWidth: 1, borderRadius: 12, padding: 14 },
  rowHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  merchant: { flex: 1, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  total: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  time: { fontSize: 11, fontFamily: "Inter_400Regular" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  badge: {
    backgroundColor: "#f4f4f5",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    color: "#52525b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  status: { fontSize: 11, fontFamily: "Inter_400Regular" },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginTop: 10,
  },
  reorderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#fecaca",
    backgroundColor: "#fef2f2",
  },
  reorderBtnText: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#ef4444",
  },
  draftLink: {
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: "#ef4444",
  },
});
