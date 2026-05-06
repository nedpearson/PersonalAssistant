import { Camera, Upload, Zap, List } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { StatusBadge } from "@/components/StatusBadge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";

export default function FridgeScannerPage() {
  const { toast } = useToast();

  function showComingSoon() {
    toast({ title: "Coming soon", description: "Fridge scanning will be available in a future update." });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50">
            <Camera className="h-5 w-5 text-teal-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Fridge Scanner</h1>
            <p className="text-xs text-zinc-500">Scan your fridge to generate meal ideas and grocery lists</p>
          </div>
        </div>
        <StatusBadge status="coming-soon" />
      </div>

      <div className="flex-1 overflow-auto px-6 py-8">
        <div className="mx-auto max-w-xl space-y-6">
          {/* Scan area */}
          <button
            onClick={showComingSoon}
            className="flex w-full flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed border-zinc-200 bg-white py-16 hover:border-teal-300 hover:bg-teal-50/30 transition-all"
          >
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-50">
              <Camera className="h-8 w-8 text-teal-400" />
            </div>
            <div className="text-center">
              <p className="text-sm font-semibold text-zinc-700">Scan your fridge</p>
              <p className="mt-1 text-xs text-zinc-400">
                Take a photo or upload an image to identify ingredients
              </p>
            </div>
          </button>

          {/* Actions */}
          <div className="grid grid-cols-2 gap-3">
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <button
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-400"
                  >
                    <Camera className="h-4 w-4" />
                    Take Photo
                  </button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Camera access coming soon</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <button
                    disabled
                    className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-400"
                  >
                    <Upload className="h-4 w-4" />
                    Upload Image
                  </button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Image upload coming soon</TooltipContent>
            </Tooltip>
          </div>

          {/* Features */}
          <div className="space-y-2">
            {[
              { icon: Zap, label: "AI-powered recognition", desc: "Automatically identifies fruits, vegetables, and packaged goods" },
              { icon: List, label: "Smart grocery suggestions", desc: "Based on your meal plan and what's running low" },
            ].map((feat) => (
              <div
                key={feat.label}
                className="flex items-start gap-3 rounded-xl border border-zinc-100 bg-white p-4"
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50">
                  <feat.icon className="h-4 w-4 text-teal-500" />
                </div>
                <div>
                  <p className="text-sm font-medium text-zinc-800">{feat.label}</p>
                  <p className="text-xs text-zinc-500">{feat.desc}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Recent scans */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-100 px-4 py-3">
              <p className="text-sm font-semibold text-zinc-800">Recent scans</p>
            </div>
            <EmptyState
              icon={<Camera className="h-5 w-5 text-zinc-400" />}
              title="No scans yet"
              description="Scan your fridge to see identified ingredients here."
              className="py-10"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
