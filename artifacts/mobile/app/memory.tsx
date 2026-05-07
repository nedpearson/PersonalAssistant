import { useCallback, useState } from "react";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetPersonalizationSummary,
  useDeleteLearnedPreference,
  useForgetPantryStapleQuantity,
  getGetPersonalizationSummaryQueryKey,
  customFetch,
} from "@workspace/api-client-react";
import type {
  PersonalizationItem,
  PersonalizationSummary,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

const SECTION_LABELS: Record<string, string> = {
  doordash: "DoorDash",
  navigation: "Navigation",
  meals: "Meals",
  grocery: "Grocery",
  family: "Family",
  learned: "Learned (voice + inferred)",
};

const SECTION_ORDER: (keyof PersonalizationSummary)[] = [
  "learned",
  "doordash",
  "navigation",
  "meals",
  "grocery",
  "family",
];

type StapleMeta = {
  lastQuantity?: number;
  lastUnit?: string | null;
  key?: string;
};

export default function MemoryScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch } = useGetPersonalizationSummary({
    query: { queryKey: getGetPersonalizationSummaryQueryKey() },
  });
  const deleteLearned = useDeleteLearnedPreference();
  const forgetStapleQty = useForgetPantryStapleQuantity();

  const [refreshing, setRefreshing] = useState(false);

  const invalidate = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetPersonalizationSummaryQueryKey(),
      }),
      queryClient.invalidateQueries(),
    ]);
  }, [queryClient]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  const handleDelete = useCallback(
    (item: PersonalizationItem) => {
      if (!item.deleteEndpoint) return;
      Alert.alert(
        "Forget this?",
        `LifeFlow will no longer remember "${item.label}". This can't be undone.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Forget it",
            style: "destructive",
            onPress: async () => {
              try {
                if (item.origin === "learned") {
                  await deleteLearned.mutateAsync({ id: item.id });
                } else {
                  await customFetch(item.deleteEndpoint!, { method: "DELETE" });
                }
                await invalidate();
              } catch (err) {
                Alert.alert(
                  "Couldn't delete",
                  (err as { data?: { message?: string } })?.data?.message ??
                    String(err),
                );
              }
            },
          },
        ],
      );
    },
    [deleteLearned, invalidate],
  );

  const handleForgetStapleQuantity = useCallback(
    async (item: PersonalizationItem) => {
      const meta = item.metadata as StapleMeta | undefined;
      const name = (meta?.key as string | undefined) ?? item.label;
      if (!name) return;
      try {
        await forgetStapleQty.mutateAsync({ name });
        await invalidate();
      } catch (err) {
        Alert.alert(
          "Couldn't clear quantity",
          (err as { data?: { message?: string } })?.data?.message ??
            String(err),
        );
      }
    },
    [forgetStapleQty, invalidate],
  );

  const totals = data?.totals;

  return (
    <>
      <Stack.Screen options={{ title: "Memory" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        <Text style={[styles.heading, { color: colors.foreground }]}>
          Memory & Personalization
        </Text>
        <Text style={[styles.sub, { color: colors.mutedForeground }]}>
          Everything LifeFlow has learned about you. Tap to forget anything.
        </Text>
        {totals ? (
          <Text style={[styles.totals, { color: colors.mutedForeground }]}>
            {totals.items} items in {totals.sections} sections
          </Text>
        ) : null}

        {isLoading ? (
          <Text style={{ color: colors.mutedForeground, marginTop: 12 }}>
            Loading memory…
          </Text>
        ) : null}
        {error ? (
          <View style={[styles.errorBox, { borderColor: colors.border }]}>
            <Text style={{ color: "#dc2626" }}>
              Couldn&apos;t load personalization data.
            </Text>
            <Pressable onPress={() => refetch()}>
              <Text style={{ color: colors.primary, marginTop: 6 }}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {data && totals?.items === 0 ? (
          <View style={[styles.empty, { borderColor: colors.border }]}>
            <Feather
              name="cpu"
              size={28}
              color={colors.mutedForeground}
              style={{ marginBottom: 8 }}
            />
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No memories yet
            </Text>
            <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
              As you use LifeFlow — saving favorites, voice commands, navigation
              aliases — they&apos;ll show up here.
            </Text>
          </View>
        ) : null}

        {data
          ? SECTION_ORDER.map((sectionKey) => {
              const items = data[sectionKey] as
                | PersonalizationItem[]
                | undefined;
              if (!items || items.length === 0) return null;
              return (
                <View key={sectionKey} style={{ marginTop: 18 }}>
                  <View style={styles.sectionHeader}>
                    <Text
                      style={[
                        styles.sectionLabel,
                        { color: colors.foreground },
                      ]}
                    >
                      {SECTION_LABELS[sectionKey] ?? sectionKey}
                    </Text>
                    <Text
                      style={[
                        styles.sectionCount,
                        { color: colors.mutedForeground },
                      ]}
                    >
                      {items.length}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.list,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    {items.map((item, idx) => {
                      const meta = item.metadata as StapleMeta | undefined;
                      const hasRememberedQty =
                        item.category === "pantry_staple" &&
                        typeof meta?.lastQuantity === "number" &&
                        Number.isFinite(meta.lastQuantity);
                      const rememberedQtyText = hasRememberedQty
                        ? `${meta!.lastQuantity}${meta?.lastUnit ? ` ${meta.lastUnit}` : ""}`
                        : null;
                      return (
                        <View
                          key={`${sectionKey}-${item.id}`}
                          style={[
                            styles.row,
                            idx > 0 && {
                              borderTopWidth: 1,
                              borderTopColor: colors.border,
                            },
                          ]}
                        >
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <View style={styles.titleRow}>
                              <Text
                                style={[
                                  styles.itemLabel,
                                  { color: colors.foreground },
                                ]}
                                numberOfLines={2}
                              >
                                {item.label}
                              </Text>
                              <View
                                style={[
                                  styles.pill,
                                  {
                                    backgroundColor: colors.background,
                                    borderColor: colors.border,
                                  },
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.pillText,
                                    { color: colors.mutedForeground },
                                  ]}
                                >
                                  {item.category}
                                </Text>
                              </View>
                              {rememberedQtyText ? (
                                <View
                                  style={styles.rememberPill}
                                  testID={`memory-remembers-${item.id}`}
                                >
                                  <Text style={styles.rememberPillText}>
                                    Remembers {rememberedQtyText}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            {item.value !== undefined && item.value !== null ? (
                              <Text
                                style={[
                                  styles.value,
                                  { color: colors.mutedForeground },
                                ]}
                                numberOfLines={3}
                              >
                                {typeof item.value === "string"
                                  ? item.value
                                  : JSON.stringify(item.value)}
                              </Text>
                            ) : null}
                            <Text
                              style={[
                                styles.source,
                                { color: colors.mutedForeground },
                              ]}
                            >
                              via {item.source}
                            </Text>
                          </View>
                          <View style={styles.actions}>
                            {hasRememberedQty ? (
                              <Pressable
                                onPress={() => handleForgetStapleQuantity(item)}
                                disabled={forgetStapleQty.isPending}
                                hitSlop={8}
                                accessibilityLabel={`Forget remembered quantity for ${item.label}`}
                                testID={`memory-forget-qty-${item.id}`}
                                style={[
                                  styles.iconBtn,
                                  forgetStapleQty.isPending && { opacity: 0.5 },
                                ]}
                              >
                                <Feather
                                  name="rotate-ccw"
                                  size={16}
                                  color="#b45309"
                                />
                              </Pressable>
                            ) : null}
                            {item.deleteEndpoint ? (
                              <Pressable
                                onPress={() => handleDelete(item)}
                                hitSlop={8}
                                accessibilityLabel={`Forget ${item.label}`}
                                style={styles.iconBtn}
                              >
                                <Feather
                                  name="trash-2"
                                  size={16}
                                  color="#dc2626"
                                />
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              );
            })
          : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, paddingBottom: 110 },
  heading: { fontSize: 22, fontFamily: "Inter_700Bold" },
  sub: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 2 },
  totals: { fontSize: 11, fontFamily: "Inter_500Medium", marginTop: 8 },
  errorBox: { borderWidth: 1, borderRadius: 10, padding: 12, marginTop: 16 },
  empty: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 24,
    alignItems: "center",
    marginTop: 24,
  },
  emptyTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  emptyDesc: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    marginTop: 4,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 6,
  },
  sectionLabel: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  sectionCount: { fontSize: 11, fontFamily: "Inter_500Medium" },
  list: { borderWidth: 1, borderRadius: 12, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 6,
  },
  itemLabel: { fontSize: 14, fontFamily: "Inter_500Medium", flexShrink: 1 },
  pill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  pillText: {
    fontSize: 9,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  rememberPill: {
    backgroundColor: "#ecfdf5",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  rememberPillText: {
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    color: "#047857",
  },
  value: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginTop: 4,
  },
  source: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginTop: 4,
  },
  actions: { flexDirection: "row", gap: 4 },
  iconBtn: { padding: 6, borderRadius: 6 },
});
