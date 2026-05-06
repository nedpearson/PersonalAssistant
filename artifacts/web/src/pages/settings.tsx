import { useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useUpdateProfile, useChangePassword, useGetSystemInfo } from "@workspace/api-client-react";
import { Settings, User, Lock, Bell, Puzzle, LogOut, AlertTriangle } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";

function SectionCard({ title, icon: Icon, children }: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="flex items-center gap-2 border-b border-zinc-100 px-6 py-4">
        <Icon className="h-4 w-4 text-zinc-400" />
        <h2 className="text-sm font-semibold text-zinc-800">{title}</h2>
      </div>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const { data: sysInfo } = useGetSystemInfo();
  const { toast } = useToast();

  const [displayName, setDisplayName] = useState(user?.displayName ?? "");
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [signOutOpen, setSignOutOpen] = useState(false);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    try {
      await updateProfile.mutateAsync({ data: { displayName: displayName || undefined } });
      await refreshUser();
      toast({ title: "Profile updated", description: "Your display name has been saved." });
    } catch (err) {
      toast({
        title: "Error",
        description: (err as { data?: { message?: string } })?.data?.message ?? "Failed to update profile.",
        variant: "destructive",
      });
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      await changePassword.mutateAsync({ data: { currentPassword: currentPw, newPassword: newPw } });
      setCurrentPw("");
      setNewPw("");
      toast({ title: "Password changed", description: "Your password has been updated." });
    } catch (err) {
      toast({
        title: "Error",
        description: (err as { data?: { message?: string } })?.data?.message ?? "Failed to change password.",
        variant: "destructive",
      });
    }
  }

  const apiOk = sysInfo?.status === "ok";
  const integrations = [
    { label: "Google Calendar", key: "googleCalendar", configured: apiOk },
    { label: "Gmail", key: "googleMail", configured: apiOk },
    { label: "OpenAI", key: "openai", configured: false },
    { label: "DoorDash", key: "doordash", configured: false },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100">
          <Settings className="h-5 w-5 text-zinc-600" />
        </div>
        <div>
          <h1 className="text-base font-semibold text-zinc-900">Settings</h1>
          <p className="text-xs text-zinc-500">Account, integrations, and preferences</p>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-6">
        <div className="mx-auto max-w-xl space-y-4">
          {/* Profile */}
          <SectionCard title="Profile" icon={User}>
            <form onSubmit={handleProfileSave} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-500">Email</label>
                <p className="text-sm text-zinc-800">{user?.email}</p>
              </div>
              <div>
                <label htmlFor="displayName" className="mb-1 block text-xs font-medium text-zinc-500">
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
              <button
                type="submit"
                disabled={updateProfile.isPending}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 transition-colors"
              >
                {updateProfile.isPending ? "Saving…" : "Save profile"}
              </button>
            </form>
          </SectionCard>

          {/* Password */}
          <SectionCard title="Password" icon={Lock}>
            <form onSubmit={handleChangePassword} className="space-y-4">
              <div>
                <label htmlFor="currentPw" className="mb-1 block text-xs font-medium text-zinc-500">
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
                <label htmlFor="newPw" className="mb-1 block text-xs font-medium text-zinc-500">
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
              <button
                type="submit"
                disabled={changePassword.isPending}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-50 transition-colors"
              >
                {changePassword.isPending ? "Changing…" : "Change password"}
              </button>
            </form>
          </SectionCard>

          {/* Integrations */}
          <SectionCard title="Integrations" icon={Puzzle}>
            <div className="space-y-2">
              {integrations.map((intg) => (
                <div
                  key={intg.key}
                  className="flex items-center justify-between rounded-lg border border-zinc-100 px-4 py-3"
                >
                  <span className="text-sm text-zinc-700">{intg.label}</span>
                  <StatusBadge
                    status={intg.configured ? "active" : "error"}
                    label={intg.configured ? "Connected" : "Not configured"}
                  />
                </div>
              ))}
            </div>
          </SectionCard>

          {/* Notifications */}
          <SectionCard title="Notifications" icon={Bell}>
            <div className="space-y-2">
              {["Daily digest", "Event reminders", "Email summaries", "AI suggestions"].map(
                (pref) => (
                  <div key={pref} className="flex items-center justify-between py-1.5">
                    <span className="text-sm text-zinc-700">{pref}</span>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span>
                          <button
                            disabled
                            className="h-5 w-9 cursor-not-allowed rounded-full bg-zinc-200"
                            aria-label="Toggle disabled"
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>Notification settings coming soon</TooltipContent>
                    </Tooltip>
                  </div>
                ),
              )}
            </div>
          </SectionCard>

          {/* Session / Sign out */}
          <SectionCard title="Session" icon={LogOut}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-zinc-800">Sign out of LifeFlow AI</p>
                <p className="text-xs text-zinc-500">You'll be redirected to the login page.</p>
              </div>
              <button
                onClick={() => setSignOutOpen(true)}
                className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors"
              >
                Sign out
              </button>
            </div>
          </SectionCard>
        </div>
      </div>

      <ConfirmDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        title="Sign out?"
        description="You'll need to sign in again to access LifeFlow AI."
        confirmLabel="Sign out"
        cancelLabel="Stay signed in"
        onConfirm={logout}
      />
    </div>
  );
}
