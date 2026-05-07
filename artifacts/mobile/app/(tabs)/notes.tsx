import {
  View, Text, TextInput, Pressable, FlatList, StyleSheet, Modal, Alert,
  ScrollView, RefreshControl, TouchableOpacity, Platform,
} from "react-native";
import { useState, useCallback, useEffect } from "react";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import {
  useListNotes, useCreateNote, useUpdateNote, useDeleteNote,
  useConvertNoteToTask, getListNotesQueryKey, getListTasksQueryKey,
  useConvertNoteToEvent, useParseGroceryPhrase,
  getListCalendarEventsQueryKey, getListGroceryItemsQueryKey,
} from "@workspace/api-client-react";
import type { ConvertNoteToEventResponse } from "@workspace/api-client-react";
import type { NoteItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

const CATEGORIES = [
  { id: "", label: "All" },
  { id: "manual", label: "Manual" },
  { id: "voice", label: "Voice" },
  { id: "ai_summary", label: "AI" },
  { id: "email_digest", label: "Email" },
];

interface NoteFormState {
  title: string;
  body: string;
  category: string;
  tags: string;
  pinned: boolean;
}
const DEFAULT_FORM: NoteFormState = { title: "", body: "", category: "manual", tags: "", pinned: false };

function noteToForm(n: NoteItem): NoteFormState {
  return {
    title: n.title ?? "",
    body: n.body,
    category: n.category ?? "manual",
    tags: (n.tags ?? []).join(", "),
    pinned: n.pinned === "true",
  };
}

function parseTags(raw: string): string[] {
  return raw.split(",").map((t) => t.trim()).filter(Boolean);
}

export default function NotesScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [activeCategory, setActiveCategory] = useState("");
  const [formVisible, setFormVisible] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteItem | null>(null);
  const [detailNote, setDetailNote] = useState<NoteItem | null>(null);
  const [form, setForm] = useState<NoteFormState>(DEFAULT_FORM);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [pickTimeFor, setPickTimeFor] = useState<{ noteId: string; suggestion: ConvertNoteToEventResponse } | null>(null);

  const { data, isLoading, refetch } = useListNotes({ category: activeCategory || undefined });
  const allNotes = data?.notes ?? [];
  const notes = search.trim()
    ? allNotes.filter((n) =>
        n.title?.toLowerCase().includes(search.toLowerCase()) ||
        n.body.toLowerCase().includes(search.toLowerCase()))
    : allNotes;

  const createNote = useCreateNote({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListNotesQueryKey() }); closeForm(); } } });
  const updateNote = useUpdateNote({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListNotesQueryKey() }); closeForm(); } } });
  const deleteNote = useDeleteNote({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListNotesQueryKey() }); setDetailNote(null); } } });
  const convertToTask = useConvertNoteToTask({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
        qc.invalidateQueries({ queryKey: getListTasksQueryKey() });
        Alert.alert("Task created", "The note has been converted to a task.");
      },
      onError() { Alert.alert("Error", "Failed to convert note to task."); },
    },
  });
  const addToCalendar = useConvertNoteToEvent({
    mutation: {
      onSuccess(res, variables) {
        if (res.status === "created" && res.event) {
          qc.invalidateQueries({ queryKey: getListCalendarEventsQueryKey() });
          qc.invalidateQueries({ queryKey: getListNotesQueryKey() });
          const when = new Date(res.event.startsAt).toLocaleString(undefined, {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
          });
          Alert.alert("Added to calendar", `${res.event.title} on ${when}.`);
          return;
        }
        if (res.status === "no_calendar") {
          Alert.alert(
            "No calendar connected",
            res.spokenReply ?? "Connect a Google calendar in Settings before adding events from notes.",
          );
          return;
        }
        // needs_datetime — open the picker
        setPickTimeFor({ noteId: variables.id, suggestion: res });
      },
      onError() { Alert.alert("Error", "Failed to create calendar event from note."); },
    },
  });
  const addToGroceries = useParseGroceryPhrase({
    mutation: {
      onSuccess(res) {
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        const created = res.result?.createdCount ?? 0;
        const merged = res.result?.mergedCount ?? 0;
        const total = created + merged;
        if (total === 0) {
          Alert.alert("Nothing added", "We couldn't find any grocery items in this note.");
        } else {
          Alert.alert(
            "Added to groceries",
            `${created} new, ${merged} merged into existing items on your default list.`,
          );
        }
      },
      onError() { Alert.alert("Error", "Failed to add note to groceries."); },
    },
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  function openCreate() {
    setEditingNote(null);
    setForm(DEFAULT_FORM);
    setFormVisible(true);
  }

  function openEdit(note: NoteItem) {
    setEditingNote(note);
    setForm(noteToForm(note));
    setDetailNote(null);
    setFormVisible(true);
  }

  function closeForm() {
    setFormVisible(false);
    setEditingNote(null);
    setForm(DEFAULT_FORM);
  }

  function handleSave() {
    if (!form.body.trim()) return;
    const tags = parseTags(form.tags);
    if (editingNote) {
      updateNote.mutate({
        id: editingNote.id,
        data: {
          title: form.title || null,
          body: form.body.trim(),
          tags: tags.length ? tags : null,
          category: form.category || null,
          pinned: form.pinned,
        },
      });
    } else {
      createNote.mutate({
        data: {
          title: form.title || undefined,
          body: form.body.trim(),
          tags: tags.length ? tags : undefined,
          category: form.category || undefined,
          pinned: form.pinned,
        },
      });
    }
  }

  function handleDelete(note: NoteItem) {
    Alert.alert("Delete note", `Delete "${note.title ?? "this note"}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteNote.mutate({ id: note.id }) },
    ]);
  }

  const s = makeStyles(colors);

  function handleAddSuggestionToCalendar(item: NoteItem) {
    const sug = item.eventSuggestion;
    if (!sug?.startsAt) return;
    addToCalendar.mutate({
      id: item.id,
      data: {
        startsAt: sug.startsAt,
        endsAt: sug.endsAt ?? null,
        title: sug.title ?? null,
        location: sug.location ?? null,
        audience: sug.audience ?? null,
        durationMinutes: sug.durationMinutes ?? null,
      },
    });
  }

  function renderNote({ item }: { item: NoteItem }) {
    const snippet = item.body.slice(0, 80);
    const sug = item.eventSuggestion;
    const showSuggestion = !!sug && !!sug.startsAt && sug.confidence >= 0.7 && !item.convertedToTaskId;
    const suggestedWhen = sug?.startsAt
      ? new Date(sug.startsAt).toLocaleString(undefined, {
          weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        })
      : null;
    const isAddingThis = addToCalendar.isPending && addToCalendar.variables?.id === item.id;
    return (
      <Pressable style={[s.noteCard, { backgroundColor: colors.card, borderColor: colors.border }]} onPress={() => setDetailNote(item)}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" }}>
          <Text style={[s.noteTitle, { color: colors.text }]} numberOfLines={1}>
            {item.title || snippet.slice(0, 30) || "(no content)"}
          </Text>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {item.pinned === "true" && <Feather name="bookmark" size={13} color="#f59e0b" />}
            {item.type === "voice_transcript" && <Feather name="mic" size={13} color="#8b5cf6" />}
          </View>
        </View>
        {item.title && <Text style={[s.noteSnippet, { color: colors.mutedForeground }]} numberOfLines={2}>{snippet}</Text>}
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8, flexWrap: "wrap", gap: 4 }}>
          <View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap" }}>
            {item.category && (
              <View style={[s.chip, { backgroundColor: colors.background }]}>
                <Text style={[s.chipText, { color: colors.mutedForeground }]}>{item.category}</Text>
              </View>
            )}
            {(item.tags ?? []).slice(0, 2).map((tag) => (
              <View key={tag} style={[s.chip, { backgroundColor: "#eef2ff" }]}>
                <Text style={[s.chipText, { color: "#6366f1" }]}>#{tag}</Text>
              </View>
            ))}
          </View>
          <Text style={[s.noteDate, { color: colors.mutedForeground }]}>
            {new Date(item.updatedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
          </Text>
        </View>
        {showSuggestion && (
          <Pressable
            onPress={(e) => { e.stopPropagation?.(); handleAddSuggestionToCalendar(item); }}
            disabled={isAddingThis}
            style={{
              marginTop: 10,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: "#bfdbfe",
              backgroundColor: "#eff6ff",
              opacity: isAddingThis ? 0.6 : 1,
            }}
          >
            <Feather name={isAddingThis ? "loader" : "calendar"} size={13} color="#2563eb" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: "#1d4ed8", fontSize: 12, fontWeight: "600" }}>
                Looks like an appointment — add to calendar?
              </Text>
              {suggestedWhen && (
                <Text style={{ color: "#3b82f6", fontSize: 11, marginTop: 1 }}>{suggestedWhen}</Text>
              )}
            </View>
          </Pressable>
        )}
      </Pressable>
    );
  }

  return (
    <View style={[s.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={s.header}>
        <Text style={[s.headerTitle, { color: colors.text }]}>Notes</Text>
        <TouchableOpacity onPress={openCreate} style={s.addBtn}>
          <Feather name="plus" size={18} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={[s.searchBar, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Feather name="search" size={16} color={colors.mutedForeground} />
        <TextInput
          style={[s.searchInput, { color: colors.text }]}
          placeholder="Search notes…"
          placeholderTextColor={colors.mutedForeground}
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch("")}>
            <Feather name="x" size={16} color={colors.mutedForeground} />
          </TouchableOpacity>
        )}
      </View>

      {/* Category tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={s.tabs}>
        {CATEGORIES.map((c) => (
          <TouchableOpacity
            key={c.id}
            style={[s.tab, activeCategory === c.id && s.tabActive]}
            onPress={() => setActiveCategory(c.id)}
          >
            <Text style={[s.tabLabel, activeCategory === c.id && s.tabLabelActive]}>{c.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Notes list */}
      <FlatList
        data={notes}
        keyExtractor={(item) => item.id}
        renderItem={renderNote}
        contentContainerStyle={notes.length === 0 ? s.emptyContainer : { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 110, gap: 10 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          isLoading ? (
            <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Loading…</Text>
          ) : (
            <View style={s.empty}>
              <Feather name="file-text" size={40} color={colors.border} />
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>No notes yet</Text>
              <TouchableOpacity onPress={openCreate} style={s.emptyBtn}>
                <Text style={s.emptyBtnText}>Create note</Text>
              </TouchableOpacity>
            </View>
          )
        }
      />

      {/* Create/Edit modal */}
      <Modal visible={formVisible} animationType="slide" presentationStyle="pageSheet" onRequestClose={closeForm}>
        <View style={[s.modal, { backgroundColor: colors.background }]}>
          <View style={s.modalHeader}>
            <TouchableOpacity onPress={closeForm}>
              <Text style={[s.modalCancel, { color: colors.mutedForeground }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[s.modalTitle, { color: colors.text }]}>{editingNote ? "Edit note" : "New note"}</Text>
            <TouchableOpacity onPress={handleSave} disabled={!form.body.trim() || createNote.isPending || updateNote.isPending}>
              <Text style={[s.modalSave, !form.body.trim() && { opacity: 0.4 }]}>
                {createNote.isPending || updateNote.isPending ? "Saving…" : "Save"}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={s.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Title (optional)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="Note title…"
              placeholderTextColor={colors.mutedForeground}
              value={form.title}
              onChangeText={(t) => setForm((f) => ({ ...f, title: t }))}
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Content *</Text>
            <TextInput
              style={[s.input, s.inputLarge, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="Start writing…"
              placeholderTextColor={colors.mutedForeground}
              value={form.body}
              onChangeText={(t) => setForm((f) => ({ ...f, body: t }))}
              multiline
              autoFocus
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Tags (comma-separated)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="work, ideas, followup"
              placeholderTextColor={colors.mutedForeground}
              value={form.tags}
              onChangeText={(t) => setForm((f) => ({ ...f, tags: t }))}
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {CATEGORIES.filter((c) => c.id).map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[s.priChip, form.category === c.id && { backgroundColor: "#6366f1", borderColor: "#6366f1" }]}
                  onPress={() => setForm((f) => ({ ...f, category: c.id }))}
                >
                  <Text style={[s.priChipLabel, { color: form.category === c.id ? "#fff" : colors.mutedForeground }]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <TouchableOpacity
              style={{ flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 24 }}
              onPress={() => setForm((f) => ({ ...f, pinned: !f.pinned }))}
            >
              <Feather name={form.pinned ? "bookmark" : "bookmark"} size={18} color={form.pinned ? "#f59e0b" : colors.mutedForeground} />
              <Text style={{ color: colors.text, fontSize: 15 }}>{form.pinned ? "Pinned" : "Pin this note"}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Detail modal */}
      <Modal visible={!!detailNote} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailNote(null)}>
        {detailNote && (
          <View style={[s.modal, { backgroundColor: colors.background }]}>
            <View style={s.modalHeader}>
              <TouchableOpacity onPress={() => setDetailNote(null)}>
                <Text style={[s.modalCancel, { color: colors.mutedForeground }]}>Close</Text>
              </TouchableOpacity>
              <Text style={[s.modalTitle, { color: colors.text }]} numberOfLines={1}>
                {detailNote.title || "Note"}
              </Text>
              <TouchableOpacity onPress={() => openEdit(detailNote)}>
                <Text style={s.modalSave}>Edit</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={s.modalBody}>
              {/* Tags */}
              {(detailNote.tags ?? []).length > 0 && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
                  {(detailNote.tags ?? []).map((tag) => (
                    <View key={tag} style={[s.chip, { backgroundColor: "#eef2ff" }]}>
                      <Text style={[s.chipText, { color: "#6366f1" }]}>#{tag}</Text>
                    </View>
                  ))}
                </View>
              )}

              {/* Body */}
              <View style={[s.detailSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={[s.detailSectionLabel, { color: colors.mutedForeground }]}>CONTENT</Text>
                <Text style={[s.detailBody, { color: colors.text }]}>{detailNote.body}</Text>
              </View>

              {/* Meta */}
              <View style={[s.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {detailNote.category && <DetailRow label="Category" value={detailNote.category} colors={colors} />}
                <DetailRow label="Type" value={detailNote.type === "voice_transcript" ? "Voice transcript" : "Text"} colors={colors} />
                {detailNote.pinned === "true" && <DetailRow label="Pinned" value="Yes" colors={colors} />}
                <DetailRow label="Created" value={new Date(detailNote.createdAt).toLocaleDateString()} colors={colors} />
                <DetailRow label="Updated" value={new Date(detailNote.updatedAt).toLocaleDateString()} colors={colors} />
                {detailNote.convertedToTaskId && <DetailRow label="Converted to task" value="Yes" colors={colors} />}
              </View>

              {/* Convert actions */}
              <Text style={[s.fieldLabel, { color: colors.mutedForeground, marginTop: 4 }]}>CONVERT TO…</Text>
              <TouchableOpacity
                style={[s.convertBtn, { backgroundColor: "#fef3c7", borderColor: "#fcd34d" }]}
                disabled={convertToTask.isPending || !!detailNote.convertedToTaskId}
                onPress={() => convertToTask.mutate({ id: detailNote.id })}
              >
                <Feather name="check-square" size={16} color="#d97706" />
                <Text style={{ color: "#d97706", fontWeight: "600", marginLeft: 8 }}>
                  {detailNote.convertedToTaskId ? "Already a task" : convertToTask.isPending ? "Converting…" : "Create task from note"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.convertBtn, { backgroundColor: "#eff6ff", borderColor: "#bfdbfe" }]}
                disabled={addToCalendar.isPending}
                onPress={() => addToCalendar.mutate({ id: detailNote.id, data: {} })}
              >
                <Feather name="calendar" size={16} color="#3b82f6" />
                <Text style={{ color: "#3b82f6", fontWeight: "600", marginLeft: 8 }}>
                  {addToCalendar.isPending ? "Adding…" : "Add to calendar"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.convertBtn, { backgroundColor: "#f0fdf4", borderColor: "#bbf7d0" }]}
                disabled={addToGroceries.isPending}
                onPress={() => {
                  const text = [detailNote.title?.trim(), detailNote.body].filter(Boolean).join("\n").trim();
                  if (!text) {
                    Alert.alert("Empty note", "There is nothing to parse from this note.");
                    return;
                  }
                  addToGroceries.mutate({ data: { text, apply: true } });
                }}
              >
                <Feather name="shopping-cart" size={16} color="#16a34a" />
                <Text style={{ color: "#16a34a", fontWeight: "600", marginLeft: 8 }}>
                  {addToGroceries.isPending ? "Adding…" : "Add to groceries"}
                </Text>
              </TouchableOpacity>

              {/* Delete */}
              <TouchableOpacity
                style={[s.deleteBtn, { borderColor: colors.border }]}
                onPress={() => handleDelete(detailNote)}
              >
                <Feather name="trash-2" size={16} color="#ef4444" />
                <Text style={s.deleteBtnText}>Delete note</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </Modal>

      <PickEventTimeModal
        visible={!!pickTimeFor}
        suggestion={pickTimeFor?.suggestion ?? null}
        onCancel={() => setPickTimeFor(null)}
        isPending={addToCalendar.isPending}
        onConfirm={(startsAt, overrides) => {
          if (!pickTimeFor) return;
          addToCalendar.mutate({
            id: pickTimeFor.noteId,
            data: {
              startsAt: startsAt.toISOString(),
              title: pickTimeFor.suggestion.suggestedTitle ?? null,
              location: overrides.location,
              audience: overrides.audience,
              durationMinutes: pickTimeFor.suggestion.suggestedDurationMinutes ?? null,
            },
          });
          setPickTimeFor(null);
        }}
        colors={colors}
      />
    </View>
  );
}

function PickEventTimeModal({
  visible, suggestion, onCancel, onConfirm, isPending, colors,
}: {
  visible: boolean;
  suggestion: ConvertNoteToEventResponse | null;
  onCancel: () => void;
  onConfirm: (startsAt: Date, overrides: { location: string | null; audience: "personal" | "family" | null }) => void;
  isPending: boolean;
  colors: ReturnType<typeof useColors>;
}) {
  const [locationValue, setLocationValue] = useState("");
  const [audienceValue, setAudienceValue] = useState<"personal" | "family" | null>(null);
  useEffect(() => {
    if (!visible) { setLocationValue(""); setAudienceValue(null); return; }
    setLocationValue(suggestion?.suggestedLocation ?? "");
    setAudienceValue(suggestion?.suggestedAudience ?? null);
  }, [visible, suggestion]);

  const overrides = () => ({
    location: locationValue.trim() ? locationValue.trim() : null,
    audience: audienceValue,
  });

  const presets = buildTimePresets();
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <View style={{
          flexDirection: "row", alignItems: "center", justifyContent: "space-between",
          paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16,
          borderBottomWidth: 1, borderBottomColor: colors.border,
        }}>
          <TouchableOpacity onPress={onCancel}>
            <Text style={{ fontSize: 16, color: colors.mutedForeground }}>Cancel</Text>
          </TouchableOpacity>
          <Text style={{ fontSize: 17, fontWeight: "600", color: colors.text }}>Pick a time</Text>
          <View style={{ width: 50 }} />
        </View>
        <ScrollView style={{ flex: 1, paddingHorizontal: 20, paddingTop: 16 }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: colors.mutedForeground, fontSize: 14, marginBottom: 4 }}>
            {suggestion?.spokenReply ?? "Pick when this should happen."}
          </Text>
          {suggestion?.suggestedTitle && (
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: "600", marginBottom: 16 }}>
              {suggestion.suggestedTitle}
            </Text>
          )}
          <Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: colors.mutedForeground, marginBottom: 8, textTransform: "uppercase" }}>
            Quick picks
          </Text>
          {presets.map((p) => (
            <TouchableOpacity
              key={p.label}
              style={{
                paddingVertical: 14, paddingHorizontal: 16,
                borderRadius: 10, borderWidth: 1, borderColor: colors.border,
                backgroundColor: colors.card, marginBottom: 8,
                flexDirection: "row", justifyContent: "space-between", alignItems: "center",
              }}
              disabled={isPending}
              onPress={() => onConfirm(p.date, overrides())}
            >
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "500" }}>{p.label}</Text>
              <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>
                {p.date.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
              </Text>
            </TouchableOpacity>
          ))}

          <Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: colors.mutedForeground, marginTop: 16, marginBottom: 6, textTransform: "uppercase" }}>
            Location {suggestion?.suggestedLocation ? "· suggested" : ""}
          </Text>
          <TextInput
            value={locationValue}
            onChangeText={setLocationValue}
            placeholder="Add a location (optional)"
            placeholderTextColor={colors.mutedForeground}
            style={{
              borderWidth: 1, borderColor: colors.border, borderRadius: 10,
              paddingHorizontal: 14, paddingVertical: 12, fontSize: 15,
              color: colors.text, backgroundColor: colors.card,
            }}
            editable={!isPending}
          />

          <Text style={{ fontSize: 11, fontWeight: "700", letterSpacing: 0.8, color: colors.mutedForeground, marginTop: 16, marginBottom: 6, textTransform: "uppercase" }}>
            Who's coming {suggestion?.suggestedAudience ? `· suggested ${suggestion.suggestedAudience}` : ""}
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {(["personal", "family"] as const).map((opt) => {
              const active = audienceValue === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  onPress={() => setAudienceValue(active ? null : opt)}
                  disabled={isPending}
                  style={{
                    paddingHorizontal: 14, paddingVertical: 8, borderRadius: 20,
                    borderWidth: 1,
                    borderColor: active ? "#6366f1" : colors.border,
                    backgroundColor: active ? "#eef2ff" : colors.card,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: "500", color: active ? "#4338ca" : colors.text, textTransform: "capitalize" }}>
                    {opt}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {audienceValue && (
              <TouchableOpacity onPress={() => setAudienceValue(null)} disabled={isPending} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ fontSize: 13, color: colors.mutedForeground }}>Clear</Text>
              </TouchableOpacity>
            )}
          </View>

          {isPending && <Text style={{ color: colors.mutedForeground, marginTop: 12, textAlign: "center" }}>Adding…</Text>}
          <View style={{ height: 40 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

function buildTimePresets(): Array<{ label: string; date: Date }> {
  const now = new Date();
  function at(daysFromNow: number, hour: number, minute = 0): Date {
    const d = new Date(now);
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(hour, minute, 0, 0);
    return d;
  }
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  inOneHour.setMinutes(0, 0, 0);
  inOneHour.setHours(inOneHour.getHours() + 1);
  return [
    { label: "In 1 hour", date: new Date(now.getTime() + 60 * 60 * 1000) },
    { label: "Tonight 7 PM", date: at(0, 19) },
    { label: "Tomorrow 9 AM", date: at(1, 9) },
    { label: "Tomorrow 6 PM", date: at(1, 18) },
    { label: "This weekend (Sat 10 AM)", date: at((6 - now.getDay() + 7) % 7 || 7, 10) },
    { label: "Next week (Mon 9 AM)", date: at(((1 - now.getDay() + 7) % 7) || 7, 9) },
  ];
}

function DetailRow({ label, value, colors }: { label: string; value: string; colors: ReturnType<typeof useColors> }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={{ fontSize: 13, color: colors.mutedForeground }}>{label}</Text>
      <Text style={{ fontSize: 13, color: colors.text, fontWeight: "500", maxWidth: "60%", textAlign: "right" }}>{value}</Text>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
    container: { flex: 1 },
    header: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: 20, paddingTop: Platform.OS === "ios" ? 60 : 24, paddingBottom: 12,
    },
    headerTitle: { fontSize: 28, fontWeight: "700" },
    addBtn: { backgroundColor: "#6366f1", borderRadius: 20, padding: 8 },
    searchBar: {
      flexDirection: "row", alignItems: "center", gap: 10,
      marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 14, paddingVertical: 10,
      borderRadius: 12, borderWidth: 1,
    },
    searchInput: { flex: 1, fontSize: 15 },
    tabsScroll: { maxHeight: 44 },
    tabs: { paddingHorizontal: 16, paddingBottom: 8, gap: 8, flexDirection: "row" },
    tab: {
      paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20,
      backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    },
    tabActive: { backgroundColor: "#6366f1", borderColor: "#6366f1" },
    tabLabel: { fontSize: 12, fontWeight: "500", color: colors.mutedForeground },
    tabLabelActive: { color: "#fff" },
    noteCard: {
      borderRadius: 12, borderWidth: 1, padding: 14,
    },
    noteTitle: { fontSize: 15, fontWeight: "600", flex: 1 },
    noteSnippet: { fontSize: 13, lineHeight: 18, marginTop: 4 },
    noteDate: { fontSize: 11 },
    chip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 20 },
    chipText: { fontSize: 11, fontWeight: "500" },
    emptyContainer: { flex: 1, justifyContent: "center", alignItems: "center" },
    empty: { alignItems: "center", gap: 12 },
    emptyText: { fontSize: 15, marginTop: 8 },
    emptyBtn: { backgroundColor: "#6366f1", paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20 },
    emptyBtnText: { color: "#fff", fontWeight: "600", fontSize: 14 },
    modal: { flex: 1 },
    modalHeader: {
      flexDirection: "row", alignItems: "center", justifyContent: "space-between",
      paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16,
      borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    modalTitle: { fontSize: 17, fontWeight: "600", flex: 1, textAlign: "center" },
    modalCancel: { fontSize: 16 },
    modalSave: { fontSize: 16, fontWeight: "600", color: "#6366f1" },
    modalBody: { flex: 1, paddingHorizontal: 20, paddingTop: 16 },
    fieldLabel: { fontSize: 11, fontWeight: "700", letterSpacing: 0.8, marginBottom: 6, marginTop: 16, textTransform: "uppercase" },
    input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginBottom: 4 },
    inputLarge: { height: 160, textAlignVertical: "top" },
    priChip: {
      paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, marginRight: 8,
      backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    },
    priChipLabel: { fontSize: 13, fontWeight: "500" },
    detailCard: { marginBottom: 16, borderRadius: 12, borderWidth: 1, overflow: "hidden", paddingHorizontal: 16 },
    detailSection: { marginBottom: 16, borderRadius: 12, borderWidth: 1, padding: 16 },
    detailSectionLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8, marginBottom: 8 },
    detailBody: { fontSize: 14, lineHeight: 22 },
    convertBtn: {
      flexDirection: "row", alignItems: "center", padding: 14, borderRadius: 12,
      borderWidth: 1, marginBottom: 10,
    },
    deleteBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
      marginTop: 8, marginBottom: 40, padding: 14, borderRadius: 12, borderWidth: 1,
    },
    deleteBtnText: { color: "#ef4444", fontWeight: "600", fontSize: 15 },
  });
}
