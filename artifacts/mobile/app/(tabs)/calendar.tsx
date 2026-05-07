import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useState, useCallback, useEffect } from "react";
import { format, isToday, isSameDay, addDays, startOfWeek } from "date-fns";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useColors } from "@/hooks/useColors";
import * as Linking from "expo-linking";
import {
  useSyncCalendar,
  useListCalendarEvents,
  useListFamilyMembers,
  useGetCalendarEvent,
  useCreateCalendarEvent,
  useUpdateCalendarEvent,
  getGetCalendarEventQueryKey,
  getListCalendarEventsQueryKey,
  getListFamilyMembersQueryKey,
  getGetFamilyScheduleQueryKey,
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

interface EditingEvent {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  location: string | null;
  calendarId: string;
  familyMemberId: string | null;
}

function EventCard({
  event,
  expanded,
  onToggle,
  onEdit,
}: {
  event: CalendarEventItem;
  expanded: boolean;
  onToggle: () => void;
  onEdit: (e: EditingEvent) => void;
}) {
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
        {expanded ? (
          <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
            <Pressable
              onPress={() => {
                const source = detail ?? event;
                onEdit({
                  id: source.id,
                  title: source.title,
                  startsAt: source.startsAt,
                  endsAt: source.endsAt,
                  location: source.location ?? null,
                  calendarId: source.calendarId,
                  familyMemberId:
                    source.familyMember?.id ?? source.familyMemberId ?? null,
                });
              }}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: "#4f46e5",
              }}
            >
              <Text style={{ color: "#4f46e5", fontSize: 12, fontWeight: "600" }}>Edit</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

function EventFormModal({
  visible,
  defaultDate,
  editing,
  onClose,
  onSaved,
}: {
  visible: boolean;
  defaultDate: Date;
  editing: EditingEvent | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const colors = useColors();
  const isEdit = !!editing;
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const [hours, setHours] = useState("9");
  const [minutes, setMinutes] = useState("00");
  const [duration, setDuration] = useState("60");
  const [location, setLocation] = useState("");
  const [familyIds, setFamilyIds] = useState<string[]>([]);
  const [baseDate, setBaseDate] = useState<Date>(defaultDate);

  // Hydrate per opened event (or reset for create).
  useEffect(() => {
    if (!visible) return;
    if (editing) {
      const start = new Date(editing.startsAt);
      const end = new Date(editing.endsAt);
      setTitle(editing.title);
      setHours(String(start.getHours()));
      setMinutes(String(start.getMinutes()).padStart(2, "0"));
      const dur = Math.max(5, Math.round((end.getTime() - start.getTime()) / 60000) || 60);
      setDuration(String(dur));
      setLocation(editing.location ?? "");
      setFamilyIds(editing.familyMemberId ? [editing.familyMemberId] : []);
      setBaseDate(start);
    } else {
      setTitle("");
      setHours("9");
      setMinutes("00");
      setDuration("60");
      setLocation("");
      setFamilyIds([]);
      setBaseDate(defaultDate);
    }
  }, [visible, editing, defaultDate]);

  function close() {
    onClose();
  }

  const familyQ = useListFamilyMembers(
    { query: { queryKey: getListFamilyMembersQueryKey() } },
  );
  const family = familyQ.data?.members ?? [];

  const create = useCreateCalendarEvent({
    mutation: {
      onSuccess: (res) => {
        if (res.event) {
          onSaved();
          close();
        } else {
          Alert.alert("More info needed", res.spokenReply ?? "Please add more details.");
        }
      },
      onError: () => Alert.alert("Failed", "Could not create event."),
    },
  });

  const update = useUpdateCalendarEvent({
    mutation: {
      onSuccess: (res, vars) => {
        if (res.status === "needs_confirmation") {
          Alert.alert(
            "Confirm reschedule",
            res.spokenReply ?? "This event has attendees. Confirm rescheduling?",
            [
              { text: "Back", style: "cancel" },
              {
                text: "Yes, reschedule",
                style: "destructive",
                onPress: () => submit(true),
              },
            ],
          );
          return;
        }
        if (res.event) {
          if (vars?.id) {
            qc.invalidateQueries({ queryKey: getGetCalendarEventQueryKey(vars.id) });
          }
          onSaved();
          close();
        }
      },
      onError: () => Alert.alert("Failed", "Could not update event."),
    },
  });

  function toggleFamily(id: string) {
    setFamilyIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function submit(confirmed = false) {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      Alert.alert("Missing title", "Please enter an event title.");
      return;
    }
    const h = Math.min(23, Math.max(0, parseInt(hours, 10) || 0));
    const m = Math.min(59, Math.max(0, parseInt(minutes, 10) || 0));
    const dur = Math.min(1440, Math.max(5, parseInt(duration, 10) || 60));
    const startsAt = new Date(baseDate);
    startsAt.setHours(h, m, 0, 0);
    if (isEdit && editing) {
      update.mutate({
        id: editing.id,
        data: {
          title: trimmedTitle,
          startsAt: startsAt.toISOString(),
          durationMinutes: dur,
          location: location.trim(),
          familyMemberIds: familyIds,
          confirmed: confirmed || undefined,
        },
      });
      return;
    }
    create.mutate({
      data: {
        title: trimmedTitle,
        startsAt: startsAt.toISOString(),
        durationMinutes: dur,
        location: location.trim() || undefined,
        familyMemberIds: familyIds.length ? familyIds : undefined,
        audience: familyIds.length ? "family" : undefined,
      },
    });
  }
  const pending = create.isPending || update.isPending;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
          <TouchableOpacity onPress={close}>
            <Text style={{ color: colors.mutedForeground, fontSize: 16 }}>Cancel</Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 17, fontFamily: "Inter_600SemiBold", color: colors.foreground }}>
            {isEdit ? "Edit event" : "New event"}
          </Text>
          <TouchableOpacity onPress={() => submit(false)} disabled={pending}>
            <Text style={{ color: colors.primary, fontSize: 16, fontWeight: "600", opacity: pending ? 0.5 : 1 }}>
              {pending ? "…" : "Save"}
            </Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
          <View>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.mutedForeground, marginBottom: 6 }}>TITLE</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Event title"
              placeholderTextColor={colors.mutedForeground}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, color: colors.foreground, fontSize: 15 }}
            />
          </View>
          <View>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.mutedForeground, marginBottom: 6 }}>
              DATE · {format(baseDate, "EEE, MMM d")}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 4 }}>Hour (0-23)</Text>
                <TextInput
                  value={hours}
                  onChangeText={setHours}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, color: colors.foreground, fontSize: 15 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 4 }}>Minute</Text>
                <TextInput
                  value={minutes}
                  onChangeText={setMinutes}
                  keyboardType="number-pad"
                  maxLength={2}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, color: colors.foreground, fontSize: 15 }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 11, color: colors.mutedForeground, marginBottom: 4 }}>Duration (min)</Text>
                <TextInput
                  value={duration}
                  onChangeText={setDuration}
                  keyboardType="number-pad"
                  maxLength={4}
                  style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, color: colors.foreground, fontSize: 15 }}
                />
              </View>
            </View>
          </View>
          <View>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.mutedForeground, marginBottom: 6 }}>LOCATION</Text>
            <TextInput
              value={location}
              onChangeText={setLocation}
              placeholder="Optional"
              placeholderTextColor={colors.mutedForeground}
              style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, color: colors.foreground, fontSize: 15 }}
            />
          </View>
          <View>
            <Text style={{ fontSize: 12, fontWeight: "600", color: colors.mutedForeground, marginBottom: 6 }}>FAMILY MEMBERS</Text>
            {family.length === 0 ? (
              <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Add family members on the Family tab first.</Text>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {family.map((m) => {
                  const active = familyIds.includes(m.id);
                  return (
                    <TouchableOpacity
                      key={m.id}
                      onPress={() => toggleFamily(m.id)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: active ? "#4f46e5" : colors.border,
                        backgroundColor: active ? "#4f46e5" : "transparent",
                      }}
                    >
                      <Text style={{ color: active ? "#fff" : colors.foreground, fontSize: 13, fontWeight: "500" }}>
                        {m.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <Text style={{ fontSize: 11, color: colors.mutedForeground, marginTop: 6 }}>
              First selected becomes the primary tag. Members with email are also invited.
            </Text>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

export default function CalendarScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EditingEvent | null>(null);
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
      <View style={[styles.header, { borderBottomColor: colors.border, paddingTop: insets.top + 12 }]}>
        <Text style={[styles.monthTitle, { color: colors.foreground }]}>
          {format(selectedDate, "MMMM yyyy")}
        </Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            onPress={() => { setEditing(null); setFormOpen(true); }}
            style={[styles.syncBtn, { backgroundColor: "#4f46e5" }]}
          >
            <Text style={styles.syncBtnText}>+ New</Text>
          </Pressable>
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
      </View>

      <EventFormModal
        visible={formOpen}
        defaultDate={selectedDate}
        editing={editing}
        onClose={() => { setFormOpen(false); setEditing(null); }}
        onSaved={() => {
          qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetFamilyScheduleQueryKey() });
        }}
      />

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
              onEdit={(e) => { setEditing(e); setFormOpen(true); }}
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
