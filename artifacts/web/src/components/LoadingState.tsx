import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function LoadingState({
  label = "Loading…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center py-20 gap-3", className)}>
      <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
      <span className="text-sm text-zinc-400">{label}</span>
    </div>
  );
}
