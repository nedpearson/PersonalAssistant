import { useCallback } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Linking,
  Alert,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetDoorDashDraft,
  getGetDoorDashDraftQueryKey,
} from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { SkippedStaplesChips } from "@/components/SkippedStaplesChips";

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

export default function DoorDashDraftDetailScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const draftId = Array.isArray(params.id) ? params.id[0] : params.id ?? "";

  const queryKey = getGetDoorDashDraftQueryKey(draftId);
  const { data, isLoading, error } = useGetDoorDashDraft(draftId, {
    query: { enabled: Boolean(draftId), queryKey },
  });

  const refresh = useCallback(async () => {
    await qc.invalidateQueries({ queryKey });
  }, [qc, queryKey]);

  const openDeepLink = useCallback(async () => {
    if (!data?.deepLinkUrl) return;
    try {
      await Linking.openURL(data.deepLinkUrl);
    } catch {
      Alert.alert("Error", "Could not open DoorDash link.");
    }
  }, [data?.deepLinkUrl]);

  return (
    <>
      <Stack.Screen options={{ title: data?.storeName ?? "Draft" }} />
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.container}
      >
        {isLoading ? (
          <View style={styles.emptyBox}>
            <ActivityIndicator color="#ef4444" />
          </View>
        ) : error || !data ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: "#b91c1c" }]}>
              Couldn't load this draft.
            </Text>
          </View>
        ) : (
          <>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.title, { color: colors.foreground }]}>
                {data.storeName ?? "DoorDash draft"}
              </Text>
              <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
                Created {timeAgo(data.createdAt)}
              </Text>
              {data.deepLinkUrl && (
                <Pressable onPress={openDeepLink} style={styles.openBtn}>
                  <Feather name="external-link" size={14} color="#fff" />
                  <Text style={styles.openBtnText}>Open in DoorDash</Text>
                </Pressable>
              )}
              {data.skippedStaples.length > 0 && (
                <SkippedStaplesChips
                  draftId={data.id}
                  skippedStaples={data.skippedStaples}
                  onChanged={refresh}
                />
              )}
            </View>

            <Text style={[styles.sectionLabel, { color: colors.mutedForeground }]}>
              Items ({data.items.length})
            </Text>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border, padding: 0 },
              ]}
            >
              {data.items.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
                    No items in this draft
                  </Text>
                </View>
              ) : (
                data.items.map((it, idx) => (
                  <View
                    key={it.id}
                    style={[
                      styles.itemRow,
                      { borderColor: colors.border },
                      idx === 0 && { borderTopWidth: 0 },
                    ]}
                  >
                    <Text
                      style={[styles.itemName, { color: colors.foreground }]}
                      numberOfLines={2}
                    >
                      {it.name}
                    </Text>
                    {(it.quantity !== 1 || it.unit) && (
                      <Text style={[styles.itemQty, { color: colors.mutedForeground }]}>
                        {it.quantity}
                        {it.unit ? ` ${it.unit}` : ""}
                      </Text>
                    )}
                  </View>
                ))
              )}
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 8 },
  title: { fontSize: 16, fontFamily: "Inter_700Bold" },
  subtitle: { fontSize: 12, fontFamily: "Inter_400Regular" },
  openBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#ef4444",
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 4,
  },
  openBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  sectionLabel: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  itemName: { flex: 1, fontSize: 14, fontFamily: "Inter_500Medium" },
  itemQty: { fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyBox: { padding: 32, alignItems: "center", gap: 10 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", textAlign: "center" },
});
