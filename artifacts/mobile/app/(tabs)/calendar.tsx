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
import { format, isToday, isSameDay, addDays, startOfWeek } from "date-fns";
import { useColors } from "@/hooks/useColors";
import * as Linking from "expo-linking";
import {
  useSyncCalendar,
  useListCalendarEvents,
  useGetCalendarEvent,
  getGetCalendarEventQueryKey,
  getListCalendarEventsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import type { CalendarEventItem } from "@workspace/api-client-react";

function WeekStrip({
  selected,
  onSelect,
}: {
  selected: Date;
  onSelect: (d: Date) => void;
}) {
  const colors = useColors();
  const weekStart = startOfWeek(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  return (
    <View style={styles.weekStrip}>
      {days.map((d) => {
        const active = isSameDay(d, selected);
        const today = isToday(d);
        return (
          <Pressable
            key={d.toISOString()}
            onPress={() => onSelect(d)}
            style={[
              styles.dayCell,
              active && { backgroundColor: colors.primary },
            ]}
          >
            <Text
              style={[
                styles.dayLabel,
                { color: active ? "#fff" : colors.mutedForeground },
              ]}
            >
              {format(d, "EEE")}
            </Text>
            <Text
              style={[
                styles.dayNum,
                {
                  color: active ? "#fff" : today ? colors.primary : colors.foreground,
                  fontFamily: today ? "Inter_700Bold" : "Inter_400Regular",
                },
              ]}
            >
              {format(d, "d")}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function EventCard({ event, expanded, onToggle }: { event: CalendarEventItem; expanded: boolean; onToggle: () => void }) {
  const colors = useColors();
  const accent = event.calendarColor ?? colors.primary;
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const detailQ = useGetCalendarEvent(event.id, {
    query: { enabled: expanded, queryKey: getGetCalendarEventQueryKey(event.id) },
  });
  const detail = detailQ.data?.event;
  const nav = detailQ.data?.navigation;
  const attendees = detail?.attendees ?? [];
  const familyMember = detail?.familyMember ?? null;

  return (
    <Pressable
      onPress={onToggle}
      style={[styles.eventCard, { backgroundColor: colors.card, borderColor: colors.border }]}
    >
      <View style={[styles.accentBar, { backgroundColor: accent }]} />
      <View style={styles.eventBody}>
        <Text style={[styles.eventTitle, { color: colors.foreground }]} numberOfLines={1}>
          {event.title}
        </Text>
        <Text style={[styles.eventTime, { color: colors.mutedForeground }]}>
          {event.allDay
            ? "All day"
            : `${format(start, "h:mm a")} – ${format(end, "h:mm a")}`}
        </Text>
        {event.location ? (
          <Text style={[styles.eventLocation, { color: colors.mutedForeground }]} numberOfLines={1}>
            📍 {event.location}
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          {event.calendarName ? (
            <Text style={[styles.eventCal, { color: accent }]}>{event.calendarName}</Text>
          ) : null}
          {event.calendarKind === "family" ? (
            <Text style={{ fontSize: 10, fontWeight: "700", color: "#9a3412", backgroundColor: "#fed7aa", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              FAMILY
            </Text>
          ) : null}
          {familyMember ? (
            <Text style={{ fontSize: 10, fontWeight: "700", color: "#3730a3", backgroundColor: "#e0e7ff", paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
              {familyMember.name.toUpperCase()}
            </Text>
          ) : null}
        </View>
        {expanded && (nav?.waze || nav?.googleMaps) ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
            {nav.waze ? (
              <Pressable
                onPress={() => Linking.openURL(nav.waze!)}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: "#0284c7" }}
              >
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>Waze</Text>
              </Pressable>
            ) : null}
            {nav.googleMaps ? (
              <Pressable
                onPress={() => Linking.openURL(nav.googleMaps!)}
                style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: "#059669" }}
              >
                <Text style={{ color: "#fff", fontSize: 12, fontWeight: "600" }}>Maps</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {expanded && attendees.length > 0 ? (
          <View style={{ marginTop: 8 }}>
            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.mutedForeground, textTransform: "uppercase" }}>
              Attendees ({attendees.length})
            </Text>
            {attendees.map((a) => (
              <Text key={a.id} style={{ fontSize: 12, color: colors.foreground, marginTop: 2 }}>
                {a.displayName ?? a.email} <Text style={{ color: colors.mutedForeground }}>· {a.response}</Text>
              </Text>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export default function CalendarScreen() {
  const colors = useColors();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const qc = useQueryClient();

  const weekStart = startOfWeek(selectedDate);
  const from = weekStart.toISOString();
  const to = addDays(weekStart, 6).toISOString();

  const { data, isLoading, refetch } = useListCalendarEvents(
    { from, to },
    { query: { queryKey: getListCalendarEventsQueryKey({ from, to }) } },
  );
  const syncMutation = useSyncCalendar();

  const events = (data?.events ?? []).filter((e) =>
    isSameDay(new Date(e.startsAt), selectedDate),
  );

  const handleSync = useCallback(async () => {
    await syncMutation.mutateAsync(undefined as unknown as void);
    await qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
  }, [syncMutation, qc]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Month + sync header */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.monthTitle, { color: colors.foreground }]}>
          {format(selectedDate, "MMMM yyyy")}
        </Text>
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

      {/* Week strip */}
      <WeekStrip selected={selectedDate} onSelect={setSelectedDate} />

      {/* Events for selected day */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.eventList}
        refreshControl={
          <RefreshControl refreshing={isLoading} onRefresh={refetch} />
        }
      >
        {isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : events.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={[styles.emptyTitle, { color: colors.foreground }]}>
              No events
            </Text>
            <Text style={[styles.emptySubtitle, { color: colors.mutedForeground }]}>
              {format(selectedDate, "EEEE, MMMM d")}
            </Text>
            <Pressable
              onPress={handleSync}
              style={[styles.syncEmptyBtn, { borderColor: colors.border }]}
            >
              <Text style={[styles.syncEmptyText, { color: colors.mutedForeground }]}>
                Sync Google Calendar
              </Text>
            </Pressable>
          </View>
        ) : (
          events.map((ev) => (
            <EventCard
              key={ev.id}
              event={ev}
              expanded={expandedId === ev.id}
              onToggle={() => setExpandedId(expandedId === ev.id ? null : ev.id)}
            />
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
  monthTitle: {
    fontSize: 20,
    fontFamily: "Inter_700Bold",
  },
  syncBtn: {
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  syncBtnText: {
    color: "#fff",
    fontSize: 13,
    fontFamily: "Inter_600SemiBold",
  },
  weekStrip: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dayCell: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 6,
    borderRadius: 10,
  },
  dayLabel: {
    fontSize: 10,
    fontFamily: "Inter_500Medium",
    textTransform: "uppercase",
  },
  dayNum: {
    fontSize: 16,
    marginTop: 2,
  },
  eventList: {
    padding: 16,
    gap: 10,
    paddingBottom: 110,
  },
  eventCard: {
    flexDirection: "row",
    borderRadius: 12,
    borderWidth: 1,
    overflow: "hidden",
  },
  accentBar: {
    width: 4,
  },
  eventBody: {
    flex: 1,
    padding: 12,
    gap: 3,
  },
  eventTitle: {
    fontSize: 15,
    fontFamily: "Inter_600SemiBold",
  },
  eventTime: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
  },
  eventLocation: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
  },
  eventCal: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    marginTop: 2,
  },
  emptyState: {
    alignItems: "center",
    paddingTop: 60,
    gap: 6,
  },
  emptyTitle: {
    fontSize: 17,
    fontFamily: "Inter_600SemiBold",
  },
  emptySubtitle: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
  },
  syncEmptyBtn: {
    marginTop: 16,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  syncEmptyText: {
    fontSize: 14,
    fontFamily: "Inter_500Medium",
  },
});
