import { ScrollView, StyleSheet, Text, View, Pressable, ActivityIndicator, Alert } from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { Platform } from "react-native";
import { router } from "expo-router";
import { format, startOfDay, endOfDay } from "date-fns";

import { useColors } from "@/hooks/useColors";
import { useAuth } from "@/context/AuthContext";
import {
  useListCalendarEvents,
  useListEmailThreads,
  useSyncEmail,
  getListEmailThreadsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

const QUICK_ACTIONS = [
  { label: "Voice", icon: "mic" as const, sfSymbol: "mic.fill", route: "/(tabs)/voice", color: "#6366f1" },
  { label: "Calendar", icon: "calendar" as const, sfSymbol: "calendar", route: "/(tabs)/calendar", color: "#3b82f6" },
  { label: "Groceries", icon: "shopping-cart" as const, sfSymbol: "cart", route: "/(tabs)/groceries", color: "#10b981" },
  { label: "AI", icon: "cpu" as const, sfSymbol: "sparkles", route: "/(tabs)/ai", color: "#8b5cf6" },
];

export default function TodayScreen() {
  const colors = useColors();
  const { user } = useAuth();
  const isIOS = Platform.OS === "ios";

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const name = user?.displayName?.split(" ")[0] || user?.email?.split("@")[0] || "";

  const todayStart = startOfDay(new Date()).toISOString();
  const todayEnd = endOfDay(new Date()).toISOString();

  const { data: eventsData, isLoading: eventsLoading } = useListCalendarEvents({
    from: todayStart,
    to: todayEnd,
  });
  const { data: emailData, isLoading: emailLoading } = useListEmailThreads();
  const qc = useQueryClient();
  const syncEmail = useSyncEmail({
    mutation: {
      onSuccess(res) {
        qc.invalidateQueries({ queryKey: getListEmailThreadsQueryKey() });
        const threads = res?.threadsUpserted ?? 0;
        const messages = res?.messagesUpserted ?? 0;
        Alert.alert(
          "Gmail synced",
          threads + messages === 0
            ? "Already up to date."
            : `Pulled ${threads} thread${threads === 1 ? "" : "s"} and ${messages} message${messages === 1 ? "" : "s"}.`,
        );
      },
      onError(err: unknown) {
        const status = (err as { status?: number; response?: { status?: number } })?.status
          ?? (err as { response?: { status?: number } })?.response?.status;
        if (status === 412 || status === 428) {
          Alert.alert(
            "Connect Gmail",
            "Connect your Google account in Settings to sync Gmail.",
          );
          return;
        }
        Alert.alert("Sync failed", "Couldn't sync Gmail right now. Please try again.");
      },
    },
  });

  const events = eventsData?.events ?? [];
  const emails = (emailData?.threads ?? []).slice(0, 3);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.container}
    >
      {/* Greeting */}
      <View style={styles.header}>
        <Text style={[styles.greeting, { color: colors.mutedForeground }]}>{greeting}</Text>
        <Text style={[styles.name, { color: colors.foreground }]}>{name}</Text>
        <Text style={[styles.dateLabel, { color: colors.mutedForeground }]}>
          {format(new Date(), "EEEE, MMMM d")}
        </Text>
      </View>

      {/* Quick actions */}
      <View style={styles.quickRow}>
        {QUICK_ACTIONS.map((action) => (
          <Pressable
            key={action.label}
            onPress={() => router.navigate(action.route as Parameters<typeof router.navigate>[0])}
            style={[styles.quickAction, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <View style={[styles.quickIcon, { backgroundColor: action.color + "18" }]}>
              {isIOS ? (
                <SymbolView name={action.sfSymbol as any} tintColor={action.color} size={20} />
              ) : (
                <Feather name={action.icon} size={18} color={action.color} />
              )}
            </View>
            <Text style={[styles.quickLabel, { color: colors.foreground }]}>{action.label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Today's events */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          {isIOS ? (
            <SymbolView name="calendar" size={16} tintColor={colors.primary} />
          ) : (
            <Feather name="calendar" size={15} color={colors.primary} />
          )}
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Today's agenda</Text>
          <Pressable onPress={() => router.navigate("/(tabs)/calendar")} style={styles.cardAction}>
            <Text style={[styles.cardActionText, { color: colors.primary }]}>See all</Text>
          </Pressable>
        </View>

        {eventsLoading ? (
          <ActivityIndicator size="small" color={colors.mutedForeground} style={styles.loadingPad} />
        ) : events.length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            No events today. Sync your Google Calendar to get started.
          </Text>
        ) : (
          events.map((ev) => (
            <Pressable
              key={ev.id}
              onPress={() => router.navigate("/(tabs)/calendar")}
              style={styles.eventRow}
            >
              <View
                style={[styles.eventDot, { backgroundColor: ev.calendarColor ?? colors.primary }]}
              />
              <View style={styles.eventContent}>
                <Text style={[styles.eventTitle, { color: colors.foreground }]} numberOfLines={1}>
                  {ev.title}
                </Text>
                <Text style={[styles.eventTime, { color: colors.mutedForeground }]}>
                  {ev.allDay ? "All day" : format(new Date(ev.startsAt), "h:mm a")}
                </Text>
              </View>
              {isIOS ? (
                <SymbolView name="chevron.right" size={12} tintColor={colors.mutedForeground} />
              ) : (
                <Feather name="chevron-right" size={12} color={colors.mutedForeground} />
              )}
            </Pressable>
          ))
        )}
      </View>

      {/* Recent emails */}
      <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.cardHeader}>
          {isIOS ? (
            <SymbolView name="envelope" size={16} tintColor={colors.primary} />
          ) : (
            <Feather name="mail" size={15} color={colors.primary} />
          )}
          <Text style={[styles.cardTitle, { color: colors.foreground }]}>Recent emails</Text>
          <Pressable
            onPress={() => syncEmail.mutate({ data: {} })}
            disabled={syncEmail.isPending}
            style={styles.cardAction}
          >
            <Text style={[styles.cardActionText, { color: colors.primary }]}>
              {syncEmail.isPending ? "Syncing…" : "Sync now"}
            </Text>
          </Pressable>
          <Pressable onPress={() => router.navigate("/(tabs)/email")} style={styles.cardAction}>
            <Text style={[styles.cardActionText, { color: colors.primary }]}>Open</Text>
          </Pressable>
        </View>

        {emailLoading ? (
          <ActivityIndicator size="small" color={colors.mutedForeground} style={styles.loadingPad} />
        ) : emails.length === 0 ? (
          <View>
            <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
              No emails yet. Tap “Sync now” to pull your Gmail.
            </Text>
            <Pressable
              onPress={() => syncEmail.mutate({ data: {} })}
              disabled={syncEmail.isPending}
              style={[styles.syncCta, { borderColor: colors.border, backgroundColor: colors.background }]}
            >
              <Text style={[styles.syncCtaText, { color: colors.primary }]}>
                {syncEmail.isPending ? "Syncing Gmail…" : "Sync Gmail"}
              </Text>
            </Pressable>
          </View>
        ) : (
          emails.map((thread) => {
            const subjectFirstWord = (thread.subject ?? "Email")[0]?.toUpperCase() ?? "E";
            return (
              <Pressable
                key={thread.id}
                onPress={() => router.navigate("/(tabs)/email")}
                style={styles.eventRow}
              >
                <View style={[styles.avatarCircle, { backgroundColor: colors.muted }]}>
                  <Text style={[styles.avatarText, { color: colors.mutedForeground }]}>
                    {subjectFirstWord}
                  </Text>
                </View>
                <View style={styles.eventContent}>
                  <Text style={[styles.eventTitle, { color: colors.foreground }]} numberOfLines={1}>
                    {thread.subject ?? "(no subject)"}
                  </Text>
                  <Text style={[styles.eventTime, { color: colors.mutedForeground }]} numberOfLines={1}>
                    {thread.snippet ?? ""}
                  </Text>
                </View>
                {false && (
                  <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />
                )}
              </Pressable>
            );
          })
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, paddingBottom: 110, gap: 16 },
  header: { paddingTop: 4 },
  greeting: { fontSize: 13, fontFamily: "Inter_400Regular", marginBottom: 2 },
  name: { fontSize: 26, fontFamily: "Inter_700Bold", marginBottom: 2 },
  dateLabel: { fontSize: 13, fontFamily: "Inter_400Regular" },
  quickRow: { flexDirection: "row", gap: 8 },
  quickAction: {
    flex: 1,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  quickLabel: { fontSize: 11, fontFamily: "Inter_500Medium" },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { flex: 1, fontSize: 14, fontFamily: "Inter_600SemiBold" },
  cardAction: { marginLeft: "auto" },
  cardActionText: { fontSize: 12, fontFamily: "Inter_500Medium" },
  loadingPad: { paddingVertical: 12 },
  emptyText: { fontSize: 13, fontFamily: "Inter_400Regular", lineHeight: 19 },
  syncCta: {
    marginTop: 10,
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  syncCtaText: { fontSize: 13, fontFamily: "Inter_600SemiBold" },
  eventRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,0,0,0.05)",
  },
  eventDot: { width: 8, height: 8, borderRadius: 4, flexShrink: 0 },
  eventContent: { flex: 1, minWidth: 0 },
  eventTitle: { fontSize: 13, fontFamily: "Inter_500Medium", marginBottom: 1 },
  eventTime: { fontSize: 11, fontFamily: "Inter_400Regular" },
  avatarCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  avatarText: { fontSize: 11, fontFamily: "Inter_600SemiBold" },
  unreadDot: { width: 7, height: 7, borderRadius: 3.5 },
});
