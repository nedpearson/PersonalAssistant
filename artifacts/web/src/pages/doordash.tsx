import { Truck, Plus, Package, MapPin, Clock } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";

export default function DoorDashPage() {
  const { toast } = useToast();

  function showComingSoon() {
    toast({ title: "Coming soon", description: "DoorDash integration will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
            <Truck className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">DoorDash</h1>
            <p className="text-xs text-zinc-500">Order from your grocery list and meal plan</p>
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
                  <Plus className="h-3.5 w-3.5" />
                  New Order
                </button>
              </span>
            </TooltipTrigger>
            <TooltipContent>DoorDash ordering coming soon</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="flex-1 overflow-auto px-6 py-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {/* Feature preview cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              { icon: Package, label: "Order from grocery list", desc: "Auto-order missing ingredients" },
              { icon: MapPin, label: "Saved addresses", desc: "Home, work, and more" },
              { icon: Clock, label: "Scheduled delivery", desc: "Plan ahead for the week" },
            ].map((feat) => (
              <button
                key={feat.label}
                onClick={showComingSoon}
                className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-left hover:border-zinc-300 hover:shadow-sm transition-all"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
                  <feat.icon className="h-4 w-4 text-red-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-800">{feat.label}</p>
                  <p className="text-xs text-zinc-500">{feat.desc}</p>
                </div>
              </button>
            ))}
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Recent orders</h2>
            </div>
            <EmptyState
              icon={<Truck className="h-6 w-6 text-zinc-400" />}
              title="No orders yet"
              description="Connect your DoorDash account to view order history and place orders directly from your grocery list."
              action={
                <button
                  onClick={showComingSoon}
                  className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white hover:bg-red-600 transition-colors"
                >
                  Connect DoorDash
                </button>
              }
              className="py-12"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
