import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Modal,
  TextInput,
  Alert,
  TouchableOpacity,
  ActivityIndicator,
} from "react-native";
import { useState } from "react";
import { format } from "date-fns";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import {
  useListFamilyMembers,
  useCreateFamilyMember,
  useUpdateFamilyMember,
  useDeleteFamilyMember,
  useGetFamilySchedule,
  getListFamilyMembersQueryKey,
  getGetFamilyScheduleQueryKey,
} from "@workspace/api-client-react";
import type { FamilyMember } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";

interface FormState {
  name: string;
  relationship: string;
  email: string;
  phone: string;
}
const EMPTY: FormState = { name: "", relationship: "", email: "", phone: "" };

export default function FamilyScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const list = useListFamilyMembers({ query: { queryKey: getListFamilyMembersQueryKey() } });
  const members: FamilyMember[] = list.data?.members ?? [];

  const scheduleParams = { days: 14, perMember: 3 };
  const scheduleQ = useGetFamilySchedule(scheduleParams, {
    query: { queryKey: getGetFamilyScheduleQueryKey(scheduleParams) },
  });
  const scheduleEntries = scheduleQ.data?.entries ?? [];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
    qc.invalidateQueries({ queryKey: getGetFamilyScheduleQueryKey() });
  };

  const create = useCreateFamilyMember({ mutation: { onSuccess: () => { invalidate(); closeModal(); } } });
  const update = useUpdateFamilyMember({ mutation: { onSuccess: () => { invalidate(); closeModal(); } } });
  const remove = useDeleteFamilyMember({ mutation: { onSuccess: invalidate } });

  const [modal, setModal] = useState<{ mode: "create" | "edit"; id?: string } | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);

  function openCreate() {
    setForm(EMPTY);
    setModal({ mode: "create" });
  }
  function openEdit(m: FamilyMember) {
    setForm({
      name: m.name,
      relationship: m.relationship ?? "",
      email: m.email ?? "",
      phone: m.phone ?? "",
    });
    setModal({ mode: "edit", id: m.id });
  }
  function closeModal() {
    setModal(null);
    setForm(EMPTY);
  }

  function submit() {
    const name = form.name.trim();
    if (!name) {
      Alert.alert("Name required", "Please enter a name.");
      return;
    }
    const data = {
      name,
      relationship: form.relationship.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
    };
    if (modal?.mode === "edit" && modal.id) {
      update.mutate({ id: modal.id, data });
    } else {
      create.mutate({ data });
    }
  }

  function confirmDelete(m: FamilyMember) {
    Alert.alert("Remove family member?", `Remove ${m.name}?`, [
      { text: "Cancel", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => remove.mutate({ id: m.id }) },
    ]);
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={[styles.container, { paddingBottom: 110 }]}>
      <View style={[styles.headerCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.headerRow}>
          <View style={[styles.iconBox, { backgroundColor: "#8b5cf618" }]}>
            <Feather name="users" size={18} color="#8b5cf6" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.foreground }]}>Family members</Text>
            <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>
              {members.length} {members.length === 1 ? "member" : "members"}
            </Text>
          </View>
          <TouchableOpacity onPress={openCreate} style={[styles.addBtn, { borderColor: "#8b5cf6" }]}>
            <Feather name="user-plus" size={14} color="#8b5cf6" />
            <Text style={[styles.addBtnText, { color: "#8b5cf6" }]}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      {list.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
      ) : members.length === 0 ? (
        <View style={[styles.empty, { borderColor: colors.border }]}>
          <View style={[styles.emptyIcon, { backgroundColor: "#8b5cf618" }]}>
            <Feather name="users" size={26} color="#8b5cf6" />
          </View>
          <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No family members yet</Text>
          <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
            Add family members to use them across calendar events, meal preferences, and tasks.
          </Text>
          <TouchableOpacity onPress={openCreate} style={[styles.primaryBtn, { backgroundColor: "#8b5cf6" }]}>
            <Feather name="user-plus" size={15} color="#fff" />
            <Text style={styles.primaryBtnText}>Add first member</Text>
          </TouchableOpacity>
        </View>
      ) : (
        members.map((m) => (
          <View key={m.id} style={[styles.memberRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.avatar, { backgroundColor: "#8b5cf618" }]}>
              <Text style={{ color: "#8b5cf6", fontWeight: "700" }}>{m.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.memberName, { color: colors.foreground }]}>{m.name}</Text>
              <Text style={[styles.memberSub, { color: colors.mutedForeground }]} numberOfLines={1}>
                {[m.relationship, m.email, m.phone].filter(Boolean).join(" · ") || "No details"}
              </Text>
            </View>
            <TouchableOpacity onPress={() => openEdit(m)} style={styles.iconBtn}>
              <Feather name="edit-2" size={15} color={colors.mutedForeground} />
            </TouchableOpacity>
            <TouchableOpacity onPress={() => confirmDelete(m)} style={styles.iconBtn}>
              <Feather name="trash-2" size={15} color="#ef4444" />
            </TouchableOpacity>
          </View>
        ))
      )}

      {members.length > 0 && (
        <View style={[styles.scheduleCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.scheduleHeader}>
            <View style={[styles.iconBox, { backgroundColor: "#4f46e518" }]}>
              <Feather name="calendar" size={16} color="#4f46e5" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.headerTitle, { color: colors.foreground }]}>Upcoming schedule</Text>
              <Text style={[styles.headerDesc, { color: colors.mutedForeground }]}>Next 3 events per member · 14 days</Text>
            </View>
          </View>
          {scheduleQ.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
          ) : scheduleEntries.length === 0 ? (
            <Text style={[styles.scheduleEmpty, { color: colors.mutedForeground }]}>
              No upcoming events tagged to family members yet. Tag members when creating events on the Calendar tab.
            </Text>
          ) : (
            scheduleEntries.map((entry) => (
              <View key={entry.member.id} style={styles.scheduleMember}>
                <View style={styles.scheduleMemberRow}>
                  <View style={[styles.scheduleAvatar, { backgroundColor: "#4f46e518" }]}>
                    <Text style={{ color: "#4f46e5", fontWeight: "700", fontSize: 12 }}>
                      {entry.member.name.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <Text style={[styles.scheduleMemberName, { color: colors.foreground }]}>{entry.member.name}</Text>
                  <Text style={[styles.scheduleCount, { color: colors.mutedForeground }]}>
                    {entry.events.length} event{entry.events.length === 1 ? "" : "s"}
                  </Text>
                </View>
                {entry.events.length === 0 ? (
                  <Text style={[styles.scheduleNone, { color: colors.mutedForeground }]}>No upcoming events</Text>
                ) : (
                  entry.events.slice(0, 3).map((ev) => (
                    <View key={ev.id} style={styles.scheduleEventRow}>
                      <View style={[styles.scheduleDot, { backgroundColor: ev.calendarColor ?? "#4f46e5" }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.scheduleEventTitle, { color: colors.foreground }]} numberOfLines={1}>
                          {ev.title}
                        </Text>
                        <Text style={[styles.scheduleEventTime, { color: colors.mutedForeground }]} numberOfLines={1}>
                          {ev.allDay
                            ? format(new Date(ev.startsAt), "EEE, MMM d") + " · all day"
                            : format(new Date(ev.startsAt), "EEE, MMM d · h:mm a")}
                          {ev.location ? ` · ${ev.location}` : ""}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            ))
          )}
        </View>
      )}

      <Modal visible={!!modal} animationType="slide" transparent onRequestClose={closeModal}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.background }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.foreground }]}>
                {modal?.mode === "edit" ? "Edit family member" : "Add family member"}
              </Text>
              <TouchableOpacity onPress={closeModal}>
                <Feather name="x" size={22} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <TextInput
              placeholder="Name"
              placeholderTextColor={colors.mutedForeground}
              value={form.name}
              onChangeText={(v) => setForm((f) => ({ ...f, name: v }))}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            />
            <TextInput
              placeholder="Relationship (e.g. Spouse, Daughter)"
              placeholderTextColor={colors.mutedForeground}
              value={form.relationship}
              onChangeText={(v) => setForm((f) => ({ ...f, relationship: v }))}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            />
            <TextInput
              placeholder="Email (optional)"
              placeholderTextColor={colors.mutedForeground}
              autoCapitalize="none"
              keyboardType="email-address"
              value={form.email}
              onChangeText={(v) => setForm((f) => ({ ...f, email: v }))}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            />
            <TextInput
              placeholder="Phone (optional)"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="phone-pad"
              value={form.phone}
              onChangeText={(v) => setForm((f) => ({ ...f, phone: v }))}
              style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
            />
            <TouchableOpacity
              onPress={submit}
              disabled={create.isPending || update.isPending}
              style={[styles.primaryBtn, { backgroundColor: "#8b5cf6", marginTop: 8 }]}
            >
              <Text style={styles.primaryBtnText}>
                {create.isPending || update.isPending ? "Saving…" : modal?.mode === "edit" ? "Save changes" : "Add member"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  headerCard: { borderWidth: 1, borderRadius: 16, padding: 14 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  iconBox: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold", marginBottom: 2 },
  headerDesc: { fontSize: 12, fontFamily: "Inter_400Regular" },
  addBtn: { flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  addBtnText: { fontSize: 12, fontFamily: "Inter_600SemiBold" },
  empty: { borderWidth: 1, borderRadius: 14, borderStyle: "dashed", padding: 24, alignItems: "center", gap: 10 },
  emptyIcon: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  emptyDesc: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
  primaryBtn: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 10, justifyContent: "center" },
  primaryBtnText: { color: "#fff", fontFamily: "Inter_600SemiBold", fontSize: 14 },
  memberRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderRadius: 12, padding: 12 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  memberName: { fontSize: 14, fontFamily: "Inter_600SemiBold" },
  memberSub: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 2 },
  iconBtn: { padding: 8 },
  modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" },
  modalCard: { borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 30, gap: 8 },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  modalTitle: { fontSize: 16, fontFamily: "Inter_600SemiBold" },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 14 },
  scheduleCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10 },
  scheduleHeader: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  scheduleEmpty: { fontSize: 12, fontFamily: "Inter_400Regular", lineHeight: 18, paddingVertical: 8 },
  scheduleMember: { gap: 6, paddingVertical: 8, borderTopWidth: 1, borderTopColor: "rgba(120,120,120,0.12)" },
  scheduleMemberRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  scheduleAvatar: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  scheduleMemberName: { fontSize: 13, fontFamily: "Inter_600SemiBold", flex: 1 },
  scheduleCount: { fontSize: 11, fontFamily: "Inter_400Regular" },
  scheduleNone: { fontSize: 11, fontFamily: "Inter_400Regular", paddingLeft: 36 },
  scheduleEventRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 36 },
  scheduleDot: { width: 6, height: 6, borderRadius: 3 },
  scheduleEventTitle: { fontSize: 13, fontFamily: "Inter_500Medium" },
  scheduleEventTime: { fontSize: 11, fontFamily: "Inter_400Regular", marginTop: 1 },
});
