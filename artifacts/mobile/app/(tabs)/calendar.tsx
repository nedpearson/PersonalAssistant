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
import {
  useSyncCalendar,
  useListCalendarEvents,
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

function EventCard({ event }: { event: CalendarEventItem }) {
  const colors = useColors();
  const accent = event.calendarColor ?? colors.primary;
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);

  return (
    <View style={[styles.eventCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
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
        {event.calendarName ? (
          <Text style={[styles.eventCal, { color: accent }]}>{event.calendarName}</Text>
        ) : null}
      </View>
    </View>
  );
}

export default function CalendarScreen() {
  const colors = useColors();
  const [selectedDate, setSelectedDate] = useState(new Date());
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
          events.map((ev) => <EventCard key={ev.id} event={ev} />)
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
    paddingBottom: 80,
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
