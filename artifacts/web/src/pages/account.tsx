import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useUpdateProfile, useChangePassword } from "@workspace/api-client-react";

export default function AccountPage() {
  const { user, refreshUser, logout } = useAuth();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);
    try {
      await updateProfile.mutateAsync({ data: { displayName: displayName || undefined } });
      await refreshUser();
      setProfileMsg("Profile updated.");
    } catch (err) {
      setProfileErr(
        (err as { data?: { message?: string } })?.data?.message ?? "Failed to update profile.",
      );
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    try {
      await changePassword.mutateAsync({ data: { currentPassword: currentPw, newPassword: newPw } });
      setPwMsg("Password changed successfully.");
      setCurrentPw("");
      setNewPw("");
    } catch (err) {
      setPwErr(
        (err as { data?: { message?: string } })?.data?.message ?? "Failed to change password.",
      );
    }
  }

  return (
    <div className="mx-auto max-w-xl py-10 px-4">
      <h1 className="mb-8 text-xl font-semibold text-zinc-900">Account settings</h1>

      {/* Profile section */}
      <section className="mb-8 rounded-xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-zinc-900">Profile</h2>
        <form onSubmit={handleProfileSave} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-zinc-600">Email</label>
            <p className="text-sm text-zinc-900">{user?.email}</p>
          </div>
          <div>
            <label htmlFor="displayName" className="mb-1 block text-sm text-zinc-600">
              Display name
            </label>
            <input
              id="displayName"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
            />
          </div>
          {profileErr && <p className="text-sm text-red-600">{profileErr}</p>}
          {profileMsg && <p className="text-sm text-emerald-600">{profileMsg}</p>}
          <button
            type="submit"
            disabled={updateProfile.isPending}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            {updateProfile.isPending ? "Saving…" : "Save"}
          </button>
        </form>
      </section>

      {/* Password section */}
      <section className="mb-8 rounded-xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-zinc-900">Change password</h2>
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label htmlFor="currentPw" className="mb-1 block text-sm text-zinc-600">
              Current password
            </label>
            <input
              id="currentPw"
              type="password"
              required
              value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
            />
          </div>
          <div>
            <label htmlFor="newPw" className="mb-1 block text-sm text-zinc-600">
              New password
            </label>
            <input
              id="newPw"
              type="password"
              required
              minLength={8}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 focus:ring-2 focus:ring-zinc-200"
            />
          </div>
          {pwErr && <p className="text-sm text-red-600">{pwErr}</p>}
          {pwMsg && <p className="text-sm text-emerald-600">{pwMsg}</p>}
          <button
            type="submit"
            disabled={changePassword.isPending}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50"
          >
            {changePassword.isPending ? "Changing…" : "Change password"}
          </button>
        </form>
      </section>

      {/* Danger zone */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-medium text-zinc-900">Session</h2>
        <button
          onClick={logout}
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
        >
          Sign out
        </button>
      </section>
    </div>
  );
}
