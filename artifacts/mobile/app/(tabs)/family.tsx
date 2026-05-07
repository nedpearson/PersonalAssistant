import {
  View,
  Text,
  Pressable,
  ScrollView,
  StyleSheet,
  Alert,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { SymbolView } from "expo-symbols";
import { Feather } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListFamilyMembers,
  useListKidProfiles,
  useCreateFamilyMember,
  useDeleteFamilyMember,
  useUpdateFamilyMember,
  useCreateKidProfile,
  useDeleteKidProfile,
  useUpdateKidProfile,
  getListFamilyMembersQueryKey,
  getListKidProfilesQueryKey,
} from "@workspace/api-client-react";
import type { FamilyMemberItem, KidProfileItem } from "@workspace/api-client-react";

const isIOS = Platform.OS === "ios";

function AddMemberModal({
  visible,
  onClose,
  onDone,
}: {
  visible: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreateFamilyMember();
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [email, setEmail] = useState("");

  async function handleAdd() {
    if (!name.trim()) return;
    try {
      await mutateAsync({ data: { name: name.trim(), relationship: relationship.trim() || undefined, email: email.trim() || undefined } });
      await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
      setName(""); setRelationship(""); setEmail("");
      onDone();
    } catch {
      Alert.alert("Error", "Failed to add family member.");
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={isIOS ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Add Family Member</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              {isIOS ? <SymbolView name="xmark.circle.fill" size={24} tintColor={colors.mutedForeground} /> : <Feather name="x" size={22} color={colors.mutedForeground} />}
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
              autoFocus
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Relationship</Text>
            <TextInput
              value={relationship}
              onChangeText={setRelationship}
              placeholder="Spouse, parent, sibling…"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Email (optional)</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="email@example.com"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Pressable
              onPress={handleAdd}
              disabled={isPending || !name.trim()}
              style={[styles.addBtn, { opacity: isPending || !name.trim() ? 0.5 : 1 }]}
            >
              {isPending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.addBtnText}>Add Member</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function AddKidModal({
  visible,
  onClose,
  onDone,
}: {
  visible: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreateKidProfile();
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [grade, setGrade] = useState("");

  async function handleAdd() {
    if (!name.trim()) return;
    try {
      await mutateAsync({ data: { name: name.trim(), school: school.trim() || undefined, grade: grade.trim() || undefined } });
      await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
      setName(""); setSchool(""); setGrade("");
      onDone();
    } catch {
      Alert.alert("Error", "Failed to add kid profile.");
    }
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={isIOS ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Add Kid Profile</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              {isIOS ? <SymbolView name="xmark.circle.fill" size={24} tintColor={colors.mutedForeground} /> : <Feather name="x" size={22} color={colors.mutedForeground} />}
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Kid's name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
              autoFocus
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>School</Text>
            <TextInput
              value={school}
              onChangeText={setSchool}
              placeholder="School name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Grade</Text>
            <TextInput
              value={grade}
              onChangeText={setGrade}
              placeholder="e.g. 3rd, K, 11"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Pressable
              onPress={handleAdd}
              disabled={isPending || !name.trim()}
              style={[styles.addBtn, { opacity: isPending || !name.trim() ? 0.5 : 1 }]}
            >
              {isPending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.addBtnText}>Add Profile</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function EditMemberModal({
  member,
  onClose,
  onDone,
}: {
  member: FamilyMemberItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useUpdateFamilyMember();
  const [name, setName] = useState(member?.name ?? "");
  const [relationship, setRelationship] = useState(member?.relationship ?? "");
  const [email, setEmail] = useState(member?.email ?? "");

  async function handleSave() {
    if (!member || !name.trim()) return;
    try {
      await mutateAsync({
        id: member.id,
        data: {
          name: name.trim(),
          relationship: relationship.trim() ? relationship.trim() : null,
          email: email.trim() ? email.trim() : null,
        },
      });
      await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
      onDone();
    } catch {
      Alert.alert("Error", "Failed to update family member.");
    }
  }

  return (
    <Modal visible={member !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={isIOS ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Edit Family Member</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              {isIOS ? <SymbolView name="xmark.circle.fill" size={24} tintColor={colors.mutedForeground} /> : <Feather name="x" size={22} color={colors.mutedForeground} />}
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Full name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
              autoFocus
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Relationship</Text>
            <TextInput
              value={relationship}
              onChangeText={setRelationship}
              placeholder="Spouse, parent, sibling…"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Email (optional)</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="email@example.com"
              placeholderTextColor={colors.mutedForeground}
              keyboardType="email-address"
              autoCapitalize="none"
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Pressable
              onPress={handleSave}
              disabled={isPending || !name.trim()}
              style={[styles.addBtn, { opacity: isPending || !name.trim() ? 0.5 : 1 }]}
            >
              {isPending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.addBtnText}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function EditKidModal({
  kid,
  onClose,
  onDone,
}: {
  kid: KidProfileItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useUpdateKidProfile();
  const [name, setName] = useState(kid?.name ?? "");
  const [school, setSchool] = useState(kid?.school ?? "");
  const [grade, setGrade] = useState(kid?.grade ?? "");

  async function handleSave() {
    if (!kid || !name.trim()) return;
    try {
      await mutateAsync({
        id: kid.id,
        data: {
          name: name.trim(),
          school: school.trim() ? school.trim() : null,
          grade: grade.trim() ? grade.trim() : null,
        },
      });
      await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
      onDone();
    } catch {
      Alert.alert("Error", "Failed to update kid profile.");
    }
  }

  return (
    <Modal visible={kid !== null} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={isIOS ? "padding" : undefined} style={{ flex: 1 }}>
        <View style={[styles.modalContainer, { backgroundColor: colors.background }]}>
          <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.foreground }]}>Edit Kid Profile</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              {isIOS ? <SymbolView name="xmark.circle.fill" size={24} tintColor={colors.mutedForeground} /> : <Feather name="x" size={22} color={colors.mutedForeground} />}
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Name *</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Kid's name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
              autoFocus
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>School</Text>
            <TextInput
              value={school}
              onChangeText={setSchool}
              placeholder="School name"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>Grade</Text>
            <TextInput
              value={grade}
              onChangeText={setGrade}
              placeholder="e.g. 3rd, K, 11"
              placeholderTextColor={colors.mutedForeground}
              style={[styles.input, { backgroundColor: colors.card, borderColor: colors.border, color: colors.foreground }]}
            />
            <Pressable
              onPress={handleSave}
              disabled={isPending || !name.trim()}
              style={[styles.addBtn, { opacity: isPending || !name.trim() ? 0.5 : 1 }]}
            >
              {isPending ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.addBtnText}>Save Changes</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function MemberRow({ member, onEdit, onDelete }: { member: FamilyMemberItem; onEdit: () => void; onDelete: () => void }) {
  const colors = useColors();
  const initials = member.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

  return (
    <View style={[styles.listRow, { borderBottomColor: colors.border }]}>
      <View style={[styles.avatar, { backgroundColor: "#8b5cf620" }]}>
        <Text style={[styles.avatarText, { color: "#8b5cf6" }]}>{initials}</Text>
      </View>
      <View style={styles.rowContent}>
        <Text style={[styles.rowTitle, { color: colors.foreground }]}>{member.name}</Text>
        <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
          {[member.relationship, member.email].filter(Boolean).join(" · ") || "No details"}
        </Text>
      </View>
      <Pressable
        onPress={onEdit}
        hitSlop={8}
        style={({ pressed }) => [styles.editBtn, { opacity: pressed ? 0.5 : 1 }]}
      >
        {isIOS ? <SymbolView name="pencil" size={16} tintColor="#8b5cf6" /> : <Feather name="edit-2" size={15} color="#8b5cf6" />}
      </Pressable>
      <Pressable
        onPress={onDelete}
        hitSlop={8}
        style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.5 : 1 }]}
      >
        {isIOS ? <SymbolView name="trash" size={16} tintColor="#ef4444" /> : <Feather name="trash-2" size={15} color="#ef4444" />}
      </Pressable>
    </View>
  );
}

function KidRow({ kid, onEdit, onDelete }: { kid: KidProfileItem; onEdit: () => void; onDelete: () => void }) {
  const colors = useColors();
  const initials = kid.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

  return (
    <View style={[styles.listRow, { borderBottomColor: colors.border }]}>
      <View style={[styles.avatar, { backgroundColor: "#f59e0b20" }]}>
        <Text style={[styles.avatarText, { color: "#d97706" }]}>{initials}</Text>
      </View>
      <View style={styles.rowContent}>
        <Text style={[styles.rowTitle, { color: colors.foreground }]}>{kid.name}</Text>
        <Text style={[styles.rowSubtitle, { color: colors.mutedForeground }]}>
          {kid.school ? `${kid.school}${kid.grade ? ` · Grade ${kid.grade}` : ""}` : "No school info"}
        </Text>
      </View>
      <Pressable
        onPress={onEdit}
        hitSlop={8}
        style={({ pressed }) => [styles.editBtn, { opacity: pressed ? 0.5 : 1 }]}
      >
        {isIOS ? <SymbolView name="pencil" size={16} tintColor="#d97706" /> : <Feather name="edit-2" size={15} color="#d97706" />}
      </Pressable>
      <Pressable
        onPress={onDelete}
        hitSlop={8}
        style={({ pressed }) => [styles.deleteBtn, { opacity: pressed ? 0.5 : 1 }]}
      >
        {isIOS ? <SymbolView name="trash" size={16} tintColor="#ef4444" /> : <Feather name="trash-2" size={15} color="#ef4444" />}
      </Pressable>
    </View>
  );
}

export default function FamilyScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAddKid, setShowAddKid] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyMemberItem | null>(null);
  const [editingKid, setEditingKid] = useState<KidProfileItem | null>(null);

  const { data: membersData, isLoading: membersLoading, error: membersError, refetch: refetchMembers } = useListFamilyMembers();
  const { data: kidsData, isLoading: kidsLoading, error: kidsError, refetch: refetchKids } = useListKidProfiles();
  const { mutateAsync: deleteMember } = useDeleteFamilyMember();
  const { mutateAsync: deleteKid } = useDeleteKidProfile();

  const members = membersData?.members ?? [];
  const kids = kidsData?.kids ?? [];

  function handleDeleteMember(m: FamilyMemberItem) {
    Alert.alert("Remove member", `Remove "${m.name}" from your family?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteMember({ id: m.id });
            await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
          } catch {
            Alert.alert("Error", "Failed to remove member.");
          }
        },
      },
    ]);
  }

  function handleDeleteKid(k: KidProfileItem) {
    Alert.alert("Remove kid profile", `Remove "${k.name}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteKid({ id: k.id });
            await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
          } catch {
            Alert.alert("Error", "Failed to remove profile.");
          }
        },
      },
    ]);
  }

  return (
    <>
      <ScrollView
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={[styles.container, { paddingBottom: 110 }]}
      >
        {/* Family members card */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>Family members</Text>
            <Text style={[styles.cardCount, { color: colors.mutedForeground }]}>
              {membersLoading ? "…" : `${members.length} member${members.length !== 1 ? "s" : ""}`}
            </Text>
          </View>

          {membersLoading ? (
            <ActivityIndicator size="small" color="#8b5cf6" style={{ paddingVertical: 20 }} />
          ) : membersError ? (
            <Pressable onPress={() => void refetchMembers()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Failed to load. Tap to retry.</Text>
            </Pressable>
          ) : members.length === 0 ? (
            <View style={[styles.emptyBox, { borderColor: colors.border }]}>
              <View style={[styles.emptyIcon, { backgroundColor: "#8b5cf618" }]}>
                {isIOS ? <SymbolView name="person.2" size={26} tintColor="#8b5cf6" /> : <Feather name="users" size={24} color="#8b5cf6" />}
              </View>
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No family members yet</Text>
              <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
                Add family members to share schedules and tasks.
              </Text>
            </View>
          ) : (
            members.map((m) => <MemberRow key={m.id} member={m} onEdit={() => setEditingMember(m)} onDelete={() => handleDeleteMember(m)} />)
          )}

          <Pressable
            onPress={() => setShowAddMember(true)}
            style={({ pressed }) => [styles.addRowBtn, { borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
          >
            {isIOS ? <SymbolView name="person.badge.plus" size={16} tintColor="#8b5cf6" /> : <Feather name="user-plus" size={15} color="#8b5cf6" />}
            <Text style={styles.addRowBtnText}>Add member</Text>
          </Pressable>
        </View>

        {/* Kids card */}
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.cardHeader}>
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>Kids</Text>
            <Text style={[styles.cardCount, { color: colors.mutedForeground }]}>
              {kidsLoading ? "…" : `${kids.length} kid${kids.length !== 1 ? "s" : ""}`}
            </Text>
          </View>

          {kidsLoading ? (
            <ActivityIndicator size="small" color="#f59e0b" style={{ paddingVertical: 20 }} />
          ) : kidsError ? (
            <Pressable onPress={() => void refetchKids()} style={styles.retryBtn}>
              <Text style={styles.retryText}>Failed to load. Tap to retry.</Text>
            </Pressable>
          ) : kids.length === 0 ? (
            <View style={[styles.emptyBox, { borderColor: colors.border }]}>
              <View style={[styles.emptyIcon, { backgroundColor: "#f59e0b18" }]}>
                {isIOS ? <SymbolView name="figure.2.and.child.holdinghands" size={26} tintColor="#d97706" /> : <Feather name="users" size={24} color="#d97706" />}
              </View>
              <Text style={[styles.emptyTitle, { color: colors.foreground }]}>No kid profiles yet</Text>
              <Text style={[styles.emptyDesc, { color: colors.mutedForeground }]}>
                Add kid profiles to track school info and schedules.
              </Text>
            </View>
          ) : (
            kids.map((k) => <KidRow key={k.id} kid={k} onEdit={() => setEditingKid(k)} onDelete={() => handleDeleteKid(k)} />)
          )}

          <Pressable
            onPress={() => setShowAddKid(true)}
            style={({ pressed }) => [styles.addRowBtn, { borderTopColor: colors.border, opacity: pressed ? 0.6 : 1 }]}
          >
            {isIOS ? <SymbolView name="plus.circle" size={16} tintColor="#d97706" /> : <Feather name="plus-circle" size={15} color="#d97706" />}
            <Text style={[styles.addRowBtnText, { color: "#d97706" }]}>Add kid profile</Text>
          </Pressable>
        </View>
      </ScrollView>

      <AddMemberModal
        visible={showAddMember}
        onClose={() => setShowAddMember(false)}
        onDone={() => setShowAddMember(false)}
      />
      <AddKidModal
        visible={showAddKid}
        onClose={() => setShowAddKid(false)}
        onDone={() => setShowAddKid(false)}
      />
      <EditMemberModal
        key={editingMember?.id ?? "no-edit-member"}
        member={editingMember}
        onClose={() => setEditingMember(null)}
        onDone={() => setEditingMember(null)}
      />
      <EditKidModal
        key={editingKid?.id ?? "no-edit-kid"}
        kid={editingKid}
        onClose={() => setEditingKid(null)}
        onDone={() => setEditingKid(null)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 16 },
  card: { borderWidth: 1, borderRadius: 16, overflow: "hidden" },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e4e4e7",
  },
  cardTitle: { fontSize: 15, fontFamily: "Inter_600SemiBold" },
  cardCount: { fontSize: 12, fontFamily: "Inter_400Regular" },
  emptyBox: {
    borderWidth: 1,
    borderRadius: 12,
    borderStyle: "dashed",
    margin: 16,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  emptyTitle: { fontSize: 14, fontFamily: "Inter_600SemiBold", marginTop: 4 },
  emptyDesc: { fontSize: 12, fontFamily: "Inter_400Regular", textAlign: "center", lineHeight: 18 },
  listRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 13, fontFamily: "Inter_700Bold" },
  rowContent: { flex: 1 },
  rowTitle: { fontSize: 14, fontFamily: "Inter_500Medium" },
  rowSubtitle: { fontSize: 12, fontFamily: "Inter_400Regular", marginTop: 2 },
  editBtn: { padding: 4, marginRight: 4 },
  deleteBtn: { padding: 4 },
  addRowBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  addRowBtnText: { fontSize: 13, fontFamily: "Inter_500Medium", color: "#8b5cf6" },
  retryBtn: { padding: 20, alignItems: "center" },
  retryText: { fontSize: 13, color: "#ef4444" },
  modalContainer: { flex: 1 },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: { fontSize: 17, fontFamily: "Inter_600SemiBold" },
  modalBody: { padding: 20, gap: 8 },
  fieldLabel: { fontSize: 12, fontFamily: "Inter_500Medium", marginTop: 8 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  addBtn: {
    backgroundColor: "#8b5cf6",
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
    marginTop: 16,
  },
  addBtnText: { color: "#fff", fontSize: 15, fontFamily: "Inter_600SemiBold" },
});
