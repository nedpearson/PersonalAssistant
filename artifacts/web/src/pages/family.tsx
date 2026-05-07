import { useState } from "react";
import {
  Users,
  UserPlus,
  Baby,
  Trash2,
  Plus,
  ChevronDown,
  ChevronUp,
  GraduationCap,
  Pencil,
} from "lucide-react";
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
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";

function AddMemberForm({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreateFamilyMember();
  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState("");
  const [email, setEmail] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await mutateAsync({ data: { name: name.trim(), relationship: relationship || undefined, email: email || undefined } });
      await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
      toast({ title: "Member added" });
      onClose();
    } catch {
      toast({ title: "Failed to add member", variant: "destructive" });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <h3 className="text-sm font-semibold text-zinc-800">Add family member</h3>
      <div className="grid gap-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name *"
          required
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
        <input
          value={relationship}
          onChange={(e) => setRelationship(e.target.value)}
          placeholder="Relationship (spouse, parent, sibling…)"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional)"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={isPending || !name.trim()}
          className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 transition-colors"
        >
          {isPending ? "Adding…" : "Add member"}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-zinc-500 hover:text-zinc-800">
          Cancel
        </button>
      </div>
    </form>
  );
}

function AddKidForm({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreateKidProfile();
  const [name, setName] = useState("");
  const [school, setSchool] = useState("");
  const [grade, setGrade] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await mutateAsync({ data: { name: name.trim(), school: school || undefined, grade: grade || undefined } });
      await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
      toast({ title: "Kid profile added" });
      onClose();
    } catch {
      toast({ title: "Failed to add kid profile", variant: "destructive" });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <h3 className="text-sm font-semibold text-zinc-800">Add kid profile</h3>
      <div className="grid gap-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name *"
          required
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
        <input
          value={school}
          onChange={(e) => setSchool(e.target.value)}
          placeholder="School (optional)"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
        <input
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          placeholder="Grade (optional)"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none ring-0 focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
        />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={isPending || !name.trim()}
          className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 transition-colors"
        >
          {isPending ? "Adding…" : "Add profile"}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-zinc-500 hover:text-zinc-800">
          Cancel
        </button>
      </div>
    </form>
  );
}

function MemberRow({ member }: { member: FamilyMemberItem }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(member.name);
  const [relationship, setRelationship] = useState(member.relationship ?? "");
  const [email, setEmail] = useState(member.email ?? "");
  const { mutateAsync: deleteMember } = useDeleteFamilyMember();
  const { mutateAsync: updateMember, isPending: isSaving } = useUpdateFamilyMember();

  async function handleDelete() {
    try {
      await deleteMember({ id: member.id });
      await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
      toast({ title: "Member removed" });
    } catch {
      toast({ title: "Failed to remove member", variant: "destructive" });
    }
  }

  function startEdit() {
    setName(member.name);
    setRelationship(member.relationship ?? "");
    setEmail(member.email ?? "");
    setEditing(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await updateMember({
        id: member.id,
        data: {
          name: name.trim(),
          relationship: relationship.trim() ? relationship.trim() : null,
          email: email.trim() ? email.trim() : null,
        },
      });
      await qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
      toast({ title: "Member updated" });
      setEditing(false);
    } catch {
      toast({ title: "Failed to update member", variant: "destructive" });
    }
  }

  const initials = member.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

  if (editing) {
    return (
      <form onSubmit={handleSave} className="space-y-3 px-5 py-4 border-b border-zinc-50 last:border-0 bg-zinc-50/50">
        <div className="grid gap-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name *"
            required
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
          <input
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
            placeholder="Relationship (spouse, parent, sibling…)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (optional)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isSaving || !name.trim()}
            className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 transition-colors"
          >
            {isSaving ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-sm text-zinc-500 hover:text-zinc-800">
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-zinc-50 last:border-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-purple-100 text-sm font-semibold text-purple-700">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-900">{member.name}</p>
          <p className="text-xs text-zinc-500">
            {[member.relationship, member.email].filter(Boolean).join(" · ") || "No details"}
          </p>
        </div>
        <button
          onClick={startEdit}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-purple-50 hover:text-purple-600 transition-colors"
          aria-label="Edit member"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => setConfirmOpen(true)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-500 transition-colors"
          aria-label="Remove member"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Remove family member"
        description={`Remove "${member.name}" from your family? This cannot be undone.`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
        destructive
      />
    </>
  );
}

function KidRow({ kid }: { kid: KidProfileItem }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(kid.name);
  const [school, setSchool] = useState(kid.school ?? "");
  const [grade, setGrade] = useState(kid.grade ?? "");
  const { mutateAsync: deleteKid } = useDeleteKidProfile();
  const { mutateAsync: updateKid, isPending: isSaving } = useUpdateKidProfile();

  async function handleDelete() {
    try {
      await deleteKid({ id: kid.id });
      await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
      toast({ title: "Kid profile removed" });
    } catch {
      toast({ title: "Failed to remove profile", variant: "destructive" });
    }
  }

  function startEdit() {
    setName(kid.name);
    setSchool(kid.school ?? "");
    setGrade(kid.grade ?? "");
    setEditing(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await updateKid({
        id: kid.id,
        data: {
          name: name.trim(),
          school: school.trim() ? school.trim() : null,
          grade: grade.trim() ? grade.trim() : null,
        },
      });
      await qc.invalidateQueries({ queryKey: getListKidProfilesQueryKey() });
      toast({ title: "Kid profile updated" });
      setEditing(false);
    } catch {
      toast({ title: "Failed to update profile", variant: "destructive" });
    }
  }

  const initials = kid.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();

  if (editing) {
    return (
      <form onSubmit={handleSave} className="space-y-3 px-5 py-4 border-b border-zinc-50 last:border-0 bg-zinc-50/50">
        <div className="grid gap-2">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name *"
            required
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
          <input
            value={school}
            onChange={(e) => setSchool(e.target.value)}
            placeholder="School (optional)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
          <input
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            placeholder="Grade (optional)"
            className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-purple-400 focus:ring-2 focus:ring-purple-100"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="submit"
            disabled={isSaving || !name.trim()}
            className="rounded-lg bg-purple-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50 transition-colors"
          >
            {isSaving ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-sm text-zinc-500 hover:text-zinc-800">
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <div className="flex items-center gap-3 px-5 py-3.5 border-b border-zinc-50 last:border-0">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-sm font-semibold text-amber-700">
          {initials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-zinc-900">{kid.name}</p>
          <p className="text-xs text-zinc-500">
            {kid.school ? (
              <span className="flex items-center gap-1">
                <GraduationCap className="h-3 w-3" />
                {kid.school}{kid.grade ? ` · Grade ${kid.grade}` : ""}
              </span>
            ) : "No school info"}
          </p>
        </div>
        <button
          onClick={startEdit}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-purple-50 hover:text-purple-600 transition-colors"
          aria-label="Edit kid profile"
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => setConfirmOpen(true)}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-500 transition-colors"
          aria-label="Remove kid profile"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Remove kid profile"
        description={`Remove "${kid.name}"? This cannot be undone.`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
        destructive
      />
    </>
  );
}

export default function FamilyPage() {
  const [showAddMember, setShowAddMember] = useState(false);
  const [showAddKid, setShowAddKid] = useState(false);

  const { data: membersData, isLoading: membersLoading, error: membersError, refetch: refetchMembers } = useListFamilyMembers();
  const { data: kidsData, isLoading: kidsLoading, error: kidsError, refetch: refetchKids } = useListKidProfiles();

  const members = membersData?.members ?? [];
  const kids = kidsData?.kids ?? [];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50">
            <Users className="h-5 w-5 text-purple-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Family</h1>
            <p className="text-xs text-zinc-500">Manage your household members and kids</p>
          </div>
        </div>
        <button
          onClick={() => { setShowAddMember(true); setShowAddKid(false); }}
          className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-700 transition-colors"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add Member
        </button>
      </div>

      <div className="flex-1 overflow-auto px-6 py-6">
        <div className="mx-auto max-w-2xl space-y-5">
          {/* Add member form */}
          {showAddMember && <AddMemberForm onClose={() => setShowAddMember(false)} />}

          {/* Family members */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Family members</h2>
              <span className="text-xs text-zinc-400">{members.length} {members.length === 1 ? "member" : "members"}</span>
            </div>
            {membersLoading ? (
              <LoadingState label="Loading members…" className="py-8" />
            ) : membersError ? (
              <ErrorState message="Failed to load family members." onRetry={() => void refetchMembers()} />
            ) : members.length === 0 ? (
              <EmptyState
                icon={<Users className="h-6 w-6 text-zinc-400" />}
                title="No family members yet"
                description="Add family members to coordinate schedules and tasks."
                action={
                  <button
                    onClick={() => setShowAddMember(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 transition-colors"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add member
                  </button>
                }
                className="py-10"
              />
            ) : (
              <div>
                {members.map((m) => <MemberRow key={m.id} member={m} />)}
                <div className="px-5 py-3 border-t border-zinc-50">
                  <button
                    onClick={() => { setShowAddMember(true); setShowAddKid(false); }}
                    className="flex items-center gap-1.5 text-xs text-purple-600 hover:text-purple-800 font-medium transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add member
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Add kid form */}
          {showAddKid && <AddKidForm onClose={() => setShowAddKid(false)} />}

          {/* Kids */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Kids</h2>
              <div className="flex items-center gap-3">
                <span className="text-xs text-zinc-400">{kids.length} {kids.length === 1 ? "kid" : "kids"}</span>
                <button
                  onClick={() => { setShowAddKid(true); setShowAddMember(false); }}
                  className="flex items-center gap-1 text-xs text-purple-600 hover:text-purple-800 font-medium transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            </div>
            {kidsLoading ? (
              <LoadingState label="Loading kids…" className="py-8" />
            ) : kidsError ? (
              <ErrorState message="Failed to load kid profiles." onRetry={() => void refetchKids()} />
            ) : kids.length === 0 ? (
              <EmptyState
                icon={<Baby className="h-6 w-6 text-zinc-400" />}
                title="No kid profiles yet"
                description="Add kid profiles to track school info and schedules."
                action={
                  <button
                    onClick={() => setShowAddKid(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add kid profile
                  </button>
                }
                className="py-10"
              />
            ) : (
              <div>
                {kids.map((k) => <KidRow key={k.id} kid={k} />)}
                <div className="px-5 py-3 border-t border-zinc-50">
                  <button
                    onClick={() => { setShowAddKid(true); setShowAddMember(false); }}
                    className="flex items-center gap-1.5 text-xs text-purple-600 hover:text-purple-800 font-medium transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add kid
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
