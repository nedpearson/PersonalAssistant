import { useState } from "react";
import { Users, UserPlus, Calendar, ShoppingCart, CheckSquare2 } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";

const FEATURE_CARDS = [
  { icon: Calendar, label: "Shared calendar", desc: "See everyone's schedule in one view" },
  { icon: ShoppingCart, label: "Shared grocery list", desc: "Collaborate on shopping in real time" },
  { icon: CheckSquare2, label: "Family tasks", desc: "Assign and track tasks for each member" },
];

export default function FamilyPage() {
  const { toast } = useToast();

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Family features will be available in a future update." });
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
            <p className="text-xs text-zinc-500">Shared calendars, tasks, and grocery lists</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status="coming-soon" />
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <button
                  disabled
                  className="flex cursor-not-allowed items-center gap-1.5 rounded-lg bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-400"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Invite Member
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Family invites coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-8">
        <div className="mx-auto max-w-2xl space-y-6">
          {/* Members */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Family members</h2>
              <span className="text-xs text-zinc-400">0 members</span>
            </div>
            <EmptyState
              icon={<Users className="h-6 w-6 text-zinc-400" />}
              title="No family members yet"
              description="Invite family members to share your calendar, grocery lists, and tasks."
              action={
                <button
                  onClick={showComingSoon}
                  className="flex items-center gap-1.5 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-700 transition-colors"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Invite by email
                </button>
              }
              className="py-12"
            />
          </div>

          {/* Features */}
          <div>
            <h2 className="mb-3 text-sm font-semibold text-zinc-700">What you can share</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {FEATURE_CARDS.map((feat) => (
                <button
                  key={feat.label}
                  onClick={showComingSoon}
                  className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-left hover:border-zinc-300 hover:shadow-sm transition-all"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50">
                    <feat.icon className="h-4 w-4 text-purple-500" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-zinc-800">{feat.label}</p>
                    <p className="text-xs text-zinc-500">{feat.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
