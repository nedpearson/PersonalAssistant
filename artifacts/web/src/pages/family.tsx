import { useState } from "react";
import { format } from "date-fns";
import { Users, UserPlus, Pencil, Trash2, Loader2, Calendar as CalendarIcon } from "lucide-react";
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
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";

interface FormState {
  name: string;
  relationship: string;
  email: string;
  phone: string;
}
const EMPTY: FormState = { name: "", relationship: "", email: "", phone: "" };

export default function FamilyPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const list = useListFamilyMembers();
  const members: FamilyMember[] = list.data?.members ?? [];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: getListFamilyMembersQueryKey() });
    qc.invalidateQueries({ queryKey: getGetFamilyScheduleQueryKey() });
  };
  const create = useCreateFamilyMember({
    mutation: {
      onSuccess: () => { invalidate(); setOpen(false); setForm(EMPTY); toast({ title: "Family member added" }); },
      onError: () => toast({ title: "Failed", description: "Could not add family member", variant: "destructive" }),
    },
  });
  const update = useUpdateFamilyMember({
    mutation: {
      onSuccess: () => { invalidate(); setOpen(false); setEditing(null); setForm(EMPTY); toast({ title: "Family member updated" }); },
      onError: () => toast({ title: "Failed", description: "Could not update", variant: "destructive" }),
    },
  });
  const remove = useDeleteFamilyMember({
    mutation: {
      onSuccess: () => { invalidate(); setConfirmDelete(null); toast({ title: "Removed" }); },
      onError: () => toast({ title: "Failed", description: "Could not remove", variant: "destructive" }),
    },
  });

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<FamilyMember | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [confirmDelete, setConfirmDelete] = useState<FamilyMember | null>(null);

  const scheduleQ = useGetFamilySchedule({ days: 14, perMember: 5 });
  const entries = scheduleQ.data?.entries ?? [];

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setOpen(true);
  }
  function openEdit(m: FamilyMember) {
    setEditing(m);
    setForm({ name: m.name, relationship: m.relationship ?? "", email: m.email ?? "", phone: m.phone ?? "" });
    setOpen(true);
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return;
    const data = {
      name,
      relationship: form.relationship.trim() || null,
      email: form.email.trim() || null,
      phone: form.phone.trim() || null,
    };
    if (editing) {
      update.mutate({ id: editing.id, data });
    } else {
      create.mutate({ data });
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50">
            <Users className="h-5 w-5 text-purple-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Family</h1>
            <p className="text-xs text-zinc-500">Members shared across calendar events, meals, and tasks</p>
          </div>
        </div>
        <button
          onClick={openCreate}
          className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-purple-700"
        >
          <UserPlus className="h-3.5 w-3.5" />
          Add member
        </button>
      </div>

      <div className="flex-1 overflow-auto px-6 py-8">
        <div className="mx-auto max-w-2xl">
          {list.isLoading ? (
            <LoadingState label="Loading family…" />
          ) : list.isError ? (
            <ErrorState message="Failed to load family members." onRetry={() => list.refetch()} />
          ) : members.length === 0 ? (
            <EmptyState
              icon={<Users className="h-6 w-6 text-zinc-400" />}
              title="No family members yet"
              description="Add members so events and meal plans can reference them by name."
              action={
                <button
                  onClick={openCreate}
                  className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add first member
                </button>
              }
              className="py-12"
            />
          ) : (
            <div className="space-y-6">
              <div className="rounded-xl border border-zinc-200 bg-white">
                <div className="border-b border-zinc-100 px-5 py-3">
                  <h2 className="text-sm font-semibold text-zinc-800">{members.length} {members.length === 1 ? "member" : "members"}</h2>
                </div>
                <ul className="divide-y divide-zinc-100">
                  {members.map((m) => (
                    <li key={m.id} className="flex items-center gap-4 px-5 py-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-purple-50 text-sm font-semibold text-purple-600">
                        {m.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-zinc-900">{m.name}</p>
                        <p className="truncate text-xs text-zinc-500">
                          {[m.relationship, m.email, m.phone].filter(Boolean).join(" · ") || "No details"}
                        </p>
                      </div>
                      <button
                        onClick={() => openEdit(m)}
                        className="rounded-md p-2 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => setConfirmDelete(m)}
                        className="rounded-md p-2 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-white">
                <div className="flex items-center gap-2 border-b border-zinc-100 px-5 py-3">
                  <CalendarIcon className="h-4 w-4 text-indigo-500" />
                  <h2 className="text-sm font-semibold text-zinc-800">Upcoming family schedule</h2>
                  <span className="text-xs text-zinc-400">next 14 days</span>
                </div>
                {scheduleQ.isLoading ? (
                  <div className="px-5 py-6"><LoadingState label="Loading schedule…" /></div>
                ) : entries.length === 0 ? (
                  <p className="px-5 py-6 text-sm text-zinc-500">No upcoming events tagged to family members yet. Tag members when creating events on the Calendar.</p>
                ) : (
                  <ul className="divide-y divide-zinc-100">
                    {entries.map((entry) => (
                      <li key={entry.member.id} className="px-5 py-4">
                        <div className="mb-2 flex items-center gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-600">
                            {entry.member.name.charAt(0).toUpperCase()}
                          </div>
                          <p className="text-sm font-semibold text-zinc-900">{entry.member.name}</p>
                          <span className="text-xs text-zinc-400">{entry.events.length} event{entry.events.length === 1 ? "" : "s"}</span>
                        </div>
                        {entry.events.length === 0 ? (
                          <p className="pl-10 text-xs text-zinc-400">No upcoming events</p>
                        ) : (
                          <ul className="space-y-1.5 pl-10">
                            {entry.events.map((ev) => (
                              <li key={ev.id} className="flex items-center gap-2 text-sm text-zinc-700">
                                <span
                                  className="inline-block h-1.5 w-1.5 rounded-full"
                                  style={{ backgroundColor: ev.calendarColor ?? "#6366f1" }}
                                />
                                <span className="font-medium">{ev.title}</span>
                                <span className="text-xs text-zinc-400">
                                  {ev.allDay
                                    ? format(new Date(ev.startsAt), "EEE, MMM d") + " · all day"
                                    : format(new Date(ev.startsAt), "EEE, MMM d · h:mm a")}
                                </span>
                                {ev.location && (
                                  <span className="truncate text-xs text-zinc-400">· {ev.location}</span>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={submit}
            className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl"
          >
            <h3 className="mb-4 text-base font-semibold text-zinc-900">
              {editing ? "Edit family member" : "Add family member"}
            </h3>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Name *</label>
                <input
                  autoFocus
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Relationship</label>
                <input
                  placeholder="e.g. Spouse, Daughter"
                  value={form.relationship}
                  onChange={(e) => setForm((f) => ({ ...f, relationship: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-600">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-purple-500 focus:outline-none focus:ring-1 focus:ring-purple-500"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setOpen(false); setEditing(null); setForm(EMPTY); }}
                className="rounded-lg px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={create.isPending || update.isPending}
                className="flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 disabled:opacity-50"
              >
                {(create.isPending || update.isPending) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {editing ? "Save changes" : "Add member"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(o) => !o && setConfirmDelete(null)}
        title="Remove family member?"
        description={confirmDelete ? `Remove ${confirmDelete.name}?` : ""}
        confirmLabel="Remove"
        destructive
        onConfirm={() => confirmDelete && remove.mutate({ id: confirmDelete.id })}
      />
    </div>
  );
}
