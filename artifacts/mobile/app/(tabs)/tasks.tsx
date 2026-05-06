import {
  View, Text, TextInput, Pressable, FlatList, StyleSheet, Modal, Alert,
  ScrollView, RefreshControl, TouchableOpacity, Platform,
} from "react-native";
import { useState, useCallback } from "react";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import {
  useListTasks, useCreateTask, useUpdateTask, useDeleteTask,
  useCompleteTask, useUncompleteTask, getListTasksQueryKey,
} from "@workspace/api-client-react";
import type { TaskItem } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

type ViewId = "today" | "upcoming" | "overdue" | "completed" | "all";

const VIEWS: { id: ViewId; label: string; icon: string }[] = [
  { id: "today", label: "Today", icon: "sun" },
  { id: "upcoming", label: "Upcoming", icon: "calendar" },
  { id: "overdue", label: "Overdue", icon: "alert-circle" },
  { id: "completed", label: "Done", icon: "check-circle" },
  { id: "all", label: "All", icon: "list" },
];

const PRIORITY_LABELS: Record<number, string> = {
  0: "None", 1: "Low", 2: "Medium", 3: "High", 4: "Urgent",
};
const PRIORITY_COLORS: Record<number, string> = {
  0: "#9ca3af", 1: "#3b82f6", 2: "#f59e0b", 3: "#f97316", 4: "#ef4444",
};

interface TaskFormState {
  title: string;
  description: string;
  category: string;
  priority: number;
  dueAt: string;
}
const DEFAULT_FORM: TaskFormState = { title: "", description: "", category: "", priority: 0, dueAt: "" };

export default function TasksScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [activeView, setActiveView] = useState<ViewId>("today");
  const [formVisible, setFormVisible] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [detailTask, setDetailTask] = useState<TaskItem | null>(null);
  const [form, setForm] = useState<TaskFormState>(DEFAULT_FORM);
  const [refreshing, setRefreshing] = useState(false);

  const { data, isLoading, refetch } = useListTasks({ view: activeView });
  const tasks = data?.tasks ?? [];

  const createTask = useCreateTask({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); closeForm(); } } });
  const updateTask = useUpdateTask({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); closeForm(); } } });
  const deleteTask = useDeleteTask({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); setDetailTask(null); } } });
  const completeTask = useCompleteTask({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); } } });
  const uncompleteTask = useUncompleteTask({ mutation: { onSuccess() { qc.invalidateQueries({ queryKey: getListTasksQueryKey() }); } } });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }, [refetch]);

  function openCreate() {
    setEditingTask(null);
    setForm(DEFAULT_FORM);
    setFormVisible(true);
  }

  function openEdit(task: TaskItem) {
    setEditingTask(task);
    setForm({
      title: task.title,
      description: task.description ?? "",
      category: task.category ?? "",
      priority: task.priority,
      dueAt: task.dueAt ? task.dueAt.slice(0, 10) : "",
    });
    setDetailTask(null);
    setFormVisible(true);
  }

  function closeForm() {
    setFormVisible(false);
    setEditingTask(null);
    setForm(DEFAULT_FORM);
  }

  function handleSave() {
    if (!form.title.trim()) return;
    const payload = {
      title: form.title.trim(),
      description: form.description || undefined,
      category: form.category || undefined,
      priority: form.priority,
      dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : undefined,
    };
    if (editingTask) {
      updateTask.mutate({ id: editingTask.id, data: payload });
    } else {
      createTask.mutate({ data: payload });
    }
  }

  function handleToggle(task: TaskItem) {
    if (task.isCompleted) {
      uncompleteTask.mutate({ id: task.id });
    } else {
      completeTask.mutate({ id: task.id });
    }
  }

  function handleDelete(task: TaskItem) {
    Alert.alert("Delete task", `Delete "${task.title}"?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => deleteTask.mutate({ id: task.id }) },
    ]);
  }

  const s = makeStyles(colors);

  function renderTask({ item }: { item: TaskItem }) {
    const priColor = PRIORITY_COLORS[item.priority] ?? "#9ca3af";
    return (
      <Pressable style={s.taskRow} onPress={() => setDetailTask(item)}>
        <TouchableOpacity onPress={() => handleToggle(item)} hitSlop={8}>
          <Feather
            name={item.isCompleted ? "check-circle" : "circle"}
            size={20}
            color={item.isCompleted ? "#22c55e" : colors.border}
          />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text
            style={[s.taskTitle, item.isCompleted && { textDecorationLine: "line-through", color: colors.mutedForeground }]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 2, flexWrap: "wrap" }}>
            {item.priority > 0 && (
              <Text style={[s.badge, { color: priColor }]}>● {PRIORITY_LABELS[item.priority]}</Text>
            )}
            {item.dueAt && (
              <Text style={s.badge}>{new Date(item.dueAt).toLocaleDateString()}</Text>
            )}
            {item.category && (
              <Text style={s.badge}>{item.category}</Text>
            )}
          </View>
        </View>
        <Feather name="chevron-right" size={16} color={colors.mutedForeground} />
      </Pressable>
    );
  }

  return (
    <View style={[s.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={s.header}>
        <Text style={[s.headerTitle, { color: colors.text }]}>Tasks</Text>
        <TouchableOpacity onPress={openCreate} style={s.addBtn}>
          <Feather name="plus" size={18} color="#fff" />
        </TouchableOpacity>
      </View>

      {/* View tabs */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={s.tabsScroll} contentContainerStyle={s.tabs}>
        {VIEWS.map((v) => (
          <TouchableOpacity
            key={v.id}
            style={[s.tab, activeView === v.id && s.tabActive]}
            onPress={() => setActiveView(v.id)}
          >
            <Feather name={v.icon as never} size={13} color={activeView === v.id ? "#fff" : colors.mutedForeground} />
            <Text style={[s.tabLabel, activeView === v.id && s.tabLabelActive]}>{v.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Task list */}
      <FlatList
        data={tasks}
        keyExtractor={(item) => item.id}
        renderItem={renderTask}
        contentContainerStyle={tasks.length === 0 ? s.emptyContainer : { paddingBottom: 100, paddingTop: 8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          isLoading ? (
            <Text style={[s.emptyText, { color: colors.mutedForeground }]}>Loading…</Text>
          ) : (
            <View style={s.empty}>
              <Feather name="check-square" size={40} color={colors.border} />
              <Text style={[s.emptyText, { color: colors.mutedForeground }]}>
                {activeView === "today" ? "All caught up for today!" :
                 activeView === "overdue" ? "No overdue tasks." : "No tasks here."}
              </Text>
              <TouchableOpacity onPress={openCreate} style={s.emptyBtn}>
                <Text style={s.emptyBtnText}>Create task</Text>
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
            <Text style={[s.modalTitle, { color: colors.text }]}>{editingTask ? "Edit task" : "New task"}</Text>
            <TouchableOpacity onPress={handleSave} disabled={!form.title.trim() || createTask.isPending || updateTask.isPending}>
              <Text style={[s.modalSave, !form.title.trim() && { opacity: 0.4 }]}>
                {createTask.isPending || updateTask.isPending ? "Saving…" : "Save"}
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={s.modalBody} keyboardShouldPersistTaps="handled">
            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Title *</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="What needs to be done?"
              placeholderTextColor={colors.mutedForeground}
              value={form.title}
              onChangeText={(t) => setForm((f) => ({ ...f, title: t }))}
              autoFocus
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Description</Text>
            <TextInput
              style={[s.input, s.inputMulti, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="Additional details…"
              placeholderTextColor={colors.mutedForeground}
              value={form.description}
              onChangeText={(t) => setForm((f) => ({ ...f, description: t }))}
              multiline
              numberOfLines={3}
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Category</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="e.g. Work, Personal"
              placeholderTextColor={colors.mutedForeground}
              value={form.category}
              onChangeText={(t) => setForm((f) => ({ ...f, category: t }))}
            />

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Priority</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {Object.entries(PRIORITY_LABELS).map(([k, v]) => (
                <TouchableOpacity
                  key={k}
                  style={[s.priChip, form.priority === Number(k) && { backgroundColor: PRIORITY_COLORS[Number(k)] }]}
                  onPress={() => setForm((f) => ({ ...f, priority: Number(k) }))}
                >
                  <Text style={[s.priChipLabel, form.priority === Number(k) && { color: "#fff" }]}>{v}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={[s.fieldLabel, { color: colors.mutedForeground }]}>Due date (YYYY-MM-DD)</Text>
            <TextInput
              style={[s.input, { backgroundColor: colors.card, color: colors.text, borderColor: colors.border }]}
              placeholder="2026-06-01"
              placeholderTextColor={colors.mutedForeground}
              value={form.dueAt}
              onChangeText={(t) => setForm((f) => ({ ...f, dueAt: t }))}
            />
          </ScrollView>
        </View>
      </Modal>

      {/* Detail modal */}
      <Modal visible={!!detailTask} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDetailTask(null)}>
        {detailTask && (
          <View style={[s.modal, { backgroundColor: colors.background }]}>
            <View style={s.modalHeader}>
              <TouchableOpacity onPress={() => setDetailTask(null)}>
                <Text style={[s.modalCancel, { color: colors.mutedForeground }]}>Close</Text>
              </TouchableOpacity>
              <Text style={[s.modalTitle, { color: colors.text }]} numberOfLines={1}>{detailTask.title}</Text>
              <TouchableOpacity onPress={() => openEdit(detailTask)}>
                <Text style={s.modalSave}>Edit</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={s.modalBody}>
              {/* Complete toggle */}
              <TouchableOpacity
                style={[s.detailAction, { backgroundColor: detailTask.isCompleted ? colors.card : "#dcfce7" }]}
                onPress={() => { handleToggle(detailTask); setDetailTask((t) => t ? { ...t, isCompleted: !t.isCompleted } : null); }}
              >
                <Feather name={detailTask.isCompleted ? "rotate-ccw" : "check-circle"} size={16} color={detailTask.isCompleted ? colors.mutedForeground : "#16a34a"} />
                <Text style={{ color: detailTask.isCompleted ? colors.mutedForeground : "#16a34a", marginLeft: 8, fontWeight: "600" }}>
                  {detailTask.isCompleted ? "Mark incomplete" : "Mark complete"}
                </Text>
              </TouchableOpacity>

              <View style={[s.detailCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                {detailTask.priority > 0 && (
                  <DetailRow label="Priority" value={PRIORITY_LABELS[detailTask.priority]} colors={colors} />
                )}
                {detailTask.category && <DetailRow label="Category" value={detailTask.category} colors={colors} />}
                {detailTask.dueAt && <DetailRow label="Due" value={new Date(detailTask.dueAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" })} colors={colors} />}
                {detailTask.recurringRule && <DetailRow label="Recurring" value={String((detailTask.recurringRule as Record<string, string>).freq ?? "Yes")} colors={colors} />}
                <DetailRow label="Source" value={detailTask.source} colors={colors} />
                <DetailRow label="Created" value={new Date(detailTask.createdAt).toLocaleDateString()} colors={colors} />
                {detailTask.completedAt && <DetailRow label="Completed" value={new Date(detailTask.completedAt).toLocaleDateString()} colors={colors} />}
              </View>

              {detailTask.description && (
                <View style={[s.detailSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[s.detailSectionLabel, { color: colors.mutedForeground }]}>DESCRIPTION</Text>
                  <Text style={[s.detailBody, { color: colors.text }]}>{detailTask.description}</Text>
                </View>
              )}

              {detailTask.notes && (
                <View style={[s.detailSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[s.detailSectionLabel, { color: colors.mutedForeground }]}>INTERNAL NOTES</Text>
                  <Text style={[s.detailBody, { color: colors.mutedForeground }]}>{detailTask.notes}</Text>
                </View>
              )}

              {detailTask.linkedObjectType && (
                <View style={[s.detailSection, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[s.detailSectionLabel, { color: colors.mutedForeground }]}>LINKED TO</Text>
                  <Text style={[s.detailBody, { color: "#6366f1" }]}>{detailTask.linkedObjectType} · {detailTask.linkedObjectId?.slice(0, 8)}…</Text>
                </View>
              )}

              {/* Delete */}
              <TouchableOpacity
                style={[s.deleteBtn, { borderColor: colors.border }]}
                onPress={() => handleDelete(detailTask)}
              >
                <Feather name="trash-2" size={16} color="#ef4444" />
                <Text style={s.deleteBtnText}>Delete task</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        )}
      </Modal>
    </View>
  );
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
    tabsScroll: { maxHeight: 44 },
    tabs: { paddingHorizontal: 16, paddingBottom: 8, gap: 8, flexDirection: "row" },
    tab: {
      flexDirection: "row", alignItems: "center", gap: 5,
      paddingHorizontal: 14, paddingVertical: 6, borderRadius: 20,
      backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    },
    tabActive: { backgroundColor: "#6366f1", borderColor: "#6366f1" },
    tabLabel: { fontSize: 12, fontWeight: "500", color: colors.mutedForeground },
    tabLabelActive: { color: "#fff" },
    taskRow: {
      flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingVertical: 12,
      borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.card,
      marginHorizontal: 12, marginTop: 4, borderRadius: 10,
    },
    taskTitle: { fontSize: 15, fontWeight: "500", color: colors.text },
    badge: { fontSize: 11, color: colors.mutedForeground },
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
    modalBody: { flex: 1, paddingHorizontal: 20, paddingTop: 20 },
    fieldLabel: { fontSize: 12, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6, marginTop: 16 },
    input: {
      borderWidth: 1, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12,
      fontSize: 15, marginBottom: 4,
    },
    inputMulti: { height: 88, textAlignVertical: "top" },
    priChip: {
      paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, marginRight: 8,
      backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border,
    },
    priChipLabel: { fontSize: 13, fontWeight: "500", color: colors.mutedForeground },
    detailAction: {
      flexDirection: "row", alignItems: "center", justifyContent: "center",
      margin: 16, padding: 14, borderRadius: 12,
    },
    detailCard: {
      marginHorizontal: 16, marginBottom: 16, borderRadius: 12,
      borderWidth: 1, overflow: "hidden", paddingHorizontal: 16,
    },
    detailSection: {
      marginHorizontal: 16, marginBottom: 16, borderRadius: 12,
      borderWidth: 1, padding: 16,
    },
    detailSectionLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8, marginBottom: 8 },
    detailBody: { fontSize: 14, lineHeight: 20 },
    deleteBtn: {
      flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
      margin: 16, marginTop: 8, padding: 14, borderRadius: 12, borderWidth: 1,
    },
    deleteBtnText: { color: "#ef4444", fontWeight: "600", fontSize: 15 },
  });
}
