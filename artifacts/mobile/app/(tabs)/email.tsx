import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useState, useCallback } from "react";
import { format, isToday, isYesterday } from "date-fns";
import { useColors } from "@/hooks/useColors";
import {
  useSyncEmail,
  useListEmailThreads,
  useGetEmailThreadMessages,
  getListEmailThreadsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { EmailThreadItem } from "@workspace/api-client-react";

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isToday(d)) return format(d, "h:mm a");
  if (isYesterday(d)) return "Yesterday";
  return format(d, "MMM d");
}

function senderName(from: string | null | undefined): string {
  if (!from) return "Unknown";
  const match = from.match(/^"?([^"<]+)"?\s*<?/);
  return match ? match[1].trim() : from.split("@")[0];
}

function ThreadDetail({
  thread,
  colors,
  onBack,
}: {
  thread: EmailThreadItem;
  colors: ReturnType<typeof useColors>;
  onBack: () => void;
}) {
  const { data, isLoading } = useGetEmailThreadMessages(thread.id);
  const messages = data?.messages ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Pressable
        onPress={onBack}
        style={[styles.backBtn, { borderBottomColor: colors.border }]}
      >
        <Text style={[styles.backBtnText, { color: colors.primary }]}>← Back</Text>
      </Pressable>
      <View style={[styles.threadHeader, { borderBottomColor: colors.border, backgroundColor: colors.card }]}>
        <Text style={[styles.threadSubject, { color: colors.foreground }]} numberOfLines={2}>
          {thread.subject || "(no subject)"}
        </Text>
        <Text style={[styles.threadMeta, { color: colors.mutedForeground }]}>
          {messages.length} message{messages.length !== 1 ? "s" : ""}
        </Text>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 110 }}>
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : messages.length === 0 ? (
          <Text style={{ color: colors.mutedForeground, textAlign: "center", marginTop: 40 }}>
            No messages
          </Text>
        ) : (
          messages.map((msg) => (
            <View
              key={msg.id}
              style={[styles.msgCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <View style={styles.msgHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.msgSender, { color: colors.foreground }]} numberOfLines={1}>
                    {senderName(msg.from)}
                  </Text>
                  {msg.from && (
                    <Text style={[styles.msgFrom, { color: colors.mutedForeground }]} numberOfLines={1}>
                      {msg.from}
                    </Text>
                  )}
                </View>
                <Text style={[styles.msgDate, { color: colors.mutedForeground }]}>
                  {msg.receivedAt ? format(new Date(msg.receivedAt), "MMM d, h:mm a") : ""}
                </Text>
              </View>
              <Text style={[styles.msgBody, { color: colors.foreground }]} numberOfLines={20}>
                {msg.bodyText || msg.snippet || "(empty)"}
              </Text>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

export default function EmailScreen() {
  const colors = useColors();
  const [selectedThread, setSelectedThread] = useState<EmailThreadItem | null>(null);
  const [category, setCategory] = useState("inbox");
  const qc = useQueryClient();

  const { data, isLoading, refetch } = useListEmailThreads(
    { category },
    { query: { queryKey: getListEmailThreadsQueryKey({ category }) } },
  );
  const syncMutation = useSyncEmail();

  const threads = data?.threads ?? [];

  const handleSync = useCallback(async () => {
    await syncMutation.mutateAsync({ data: { maxThreads: 50, query: "in:inbox OR in:sent" } });
    await qc.invalidateQueries({ queryKey: getListEmailThreadsQueryKey() });
  }, [syncMutation, qc]);

  if (selectedThread) {
    return (
      <ThreadDetail
        thread={selectedThread}
        colors={colors}
        onBack={() => setSelectedThread(null)}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>Gmail</Text>
        <Pressable
          onPress={handleSync}
          disabled={syncMutation.isPending}
          style={[styles.syncBtn, { backgroundColor: colors.primary }]}
        >
          <Text style={styles.syncBtnText}>
            {syncMutation.isPending ? "Syncing…" : "↻ Sync"}
          </Text>
        </Pressable>
      </View>

      {/* Category pills */}
      <View style={[styles.catRow, { borderBottomColor: colors.border }]}>
        {["inbox", "sent", "other"].map((cat) => (
          <Pressable
            key={cat}
            onPress={() => setCategory(cat)}
            style={[
              styles.catPill,
              {
                backgroundColor: category === cat ? colors.primary : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.catPillText,
                { color: category === cat ? "#fff" : colors.mutedForeground },
              ]}
            >
              {cat.charAt(0).toUpperCase() + cat.slice(1)}
            </Text>
          </Pressable>
        ))}
      </View>

      {/* Thread list */}
      <ScrollView
        style={{ flex: 1 }}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} />}
      >
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : threads.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No emails</Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              Tap Sync to load your Gmail
            </Text>
            <Pressable
              onPress={handleSync}
              style={[styles.syncEmptyBtn, { borderColor: colors.border }]}
            >
              <Text style={[styles.syncEmptyText, { color: colors.mutedForeground }]}>
                Sync Gmail
              </Text>
            </Pressable>
          </View>
        ) : (
          threads.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => setSelectedThread(t)}
              style={[styles.threadRow, { borderBottomColor: colors.border, backgroundColor: colors.card }]}
            >
              <View style={styles.threadRowTop}>
                <Text
                  style={[styles.threadSubjectSmall, { color: colors.foreground }]}
                  numberOfLines={1}
                >
                  {t.subject || "(no subject)"}
                </Text>
                <Text style={[styles.threadDate, { color: colors.mutedForeground }]}>
                  {formatDate(t.lastMessageAt)}
                </Text>
              </View>
              {t.snippet ? (
                <Text
                  style={[styles.threadSnippet, { color: colors.mutedForeground }]}
                  numberOfLines={1}
                >
                  {t.snippet}
                </Text>
              ) : null}
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTitle: { fontSize: 20, fontFamily: "Inter_700Bold" },
  syncBtn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  syncBtnText: { color: "#fff", fontSize: 13, fontFamily: "Inter_600SemiBold" },
  catRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
  },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 20,
    borderWidth: 1,
  },
  catPillText: { fontSize: 13, fontFamily: "Inter_500Medium" },
  threadRow: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderBottomWidth: 1,
  },
  threadRowTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  threadSubjectSmall: { flex: 1, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  threadDate: { fontSize: 12, fontFamily: "Inter_400Regular", flexShrink: 0 },
  threadSnippet: { marginTop: 3, fontSize: 13, fontFamily: "Inter_400Regular" },
  emptyState: { alignItems: "center", paddingTop: 60, gap: 6 },
  emptyTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  emptySubtitle: { fontSize: 14, fontFamily: "Inter_400Regular" },
  syncEmptyBtn: { marginTop: 16, borderWidth: 1, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 10 },
  syncEmptyText: { fontSize: 14, fontFamily: "Inter_500Medium" },
  backBtn: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1 },
  backBtnText: { fontSize: 15, fontFamily: "Inter_500Medium" },
  threadHeader: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  threadSubject: { fontSize: 16, fontFamily: "Inter_700Bold" },
  threadMeta: { fontSize: 13, fontFamily: "Inter_400Regular", marginTop: 3 },
  msgCard: { borderRadius: 12, borderWidth: 1, padding: 14 },
  msgHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 10 },
  msgSender: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  msgFrom: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 1 },
  msgDate: { fontSize: 11, fontFamily: "Inter_400Regular" },
  msgBody: { fontSize: 14, fontFamily: "Inter_400Regular", lineHeight: 20 },
});
