import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Link } from "wouter";
import {
  useAddItemToDoorDashDraft,
  useRemovePantryStaple,
} from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";

interface Props {
  draftId: string;
  skippedStaples: string[];
  onChanged?: () => void | Promise<void>;
}

export function SkippedStaplesChips({ draftId, skippedStaples, onChanged }: Props) {
  const { toast } = useToast();
  const addItemToDraft = useAddItemToDoorDashDraft();
  const removeStaple = useRemovePantryStaple();
  const [openName, setOpenName] = useState<string | null>(null);
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");

  if (!skippedStaples || skippedStaples.length === 0) return null;

  function open(name: string) {
    setOpenName(name);
    setQty("1");
    setUnit("");
  }
  function close() {
    setOpenName(null);
    setQty("1");
    setUnit("");
  }

  async function handleAdd(name: string) {
    const qtyNum = Number(qty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast({ title: "Quantity must be greater than 0", variant: "destructive" });
      return;
    }
    const unitTrimmed = unit.trim();
    try {
      await addItemToDraft.mutateAsync({
        draftId,
        data: {
          name,
          quantity: qtyNum,
          unit: unitTrimmed === "" ? null : unitTrimmed,
        },
      });
      await onChanged?.();
      close();
      toast({ title: `Added ${name} to draft` });
    } catch {
      toast({ title: "Couldn't add to draft", variant: "destructive" });
    }
  }

  async function handleStop(name: string) {
    try {
      await removeStaple.mutateAsync({ name: encodeURIComponent(name) });
      await onChanged?.();
      close();
      toast({ title: `Won't skip ${name} anymore` });
    } catch {
      toast({ title: "Couldn't update memory", variant: "destructive" });
    }
  }

  const busy = addItemToDraft.isPending || removeStaple.isPending;

  return (
    <div
      className="mt-2 flex flex-wrap items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5"
      data-testid={`draft-skipped-staples-${draftId}`}
    >
      <Sparkles className="h-3 w-3 text-amber-600" />
      <span className="text-[11px] font-medium text-amber-800">
        You usually have this — skipped:
      </span>
      {skippedStaples.map((name) => {
        const isOpen = openName === name;
        return (
          <div key={name} className="relative">
            <button
              type="button"
              onClick={() => (isOpen ? close() : open(name))}
              data-testid={`skipped-staple-chip-${draftId}-${name}`}
              className={`rounded-full bg-white px-2 py-0.5 text-[11px] text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 hover:ring-amber-300 transition-colors ${
                isOpen ? "ring-amber-400" : ""
              }`}
            >
              {name}
            </button>
            {isOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => close()} />
                <div
                  className="absolute left-0 top-full z-20 mt-1 w-64 rounded-md border border-zinc-200 bg-white p-3 shadow-lg"
                  data-testid={`skipped-staple-menu-${draftId}-${name}`}
                >
                  <p className="mb-2 text-[11px] font-medium text-zinc-700">
                    Add {name} to draft
                  </p>
                  <div className="mb-2 flex gap-2">
                    <div className="flex-1">
                      <label className="mb-0.5 block text-[10px] uppercase tracking-wide text-zinc-500">
                        Quantity
                      </label>
                      <input
                        type="number"
                        min="0.0001"
                        step="any"
                        value={qty}
                        onChange={(e) => setQty(e.target.value)}
                        data-testid={`skipped-staple-qty-${draftId}-${name}`}
                        className="w-full rounded-md border border-zinc-200 px-2 py-1 text-xs focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex-1">
                      <label className="mb-0.5 block text-[10px] uppercase tracking-wide text-zinc-500">
                        Unit
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. gallon"
                        maxLength={32}
                        value={unit}
                        onChange={(e) => setUnit(e.target.value)}
                        data-testid={`skipped-staple-unit-${draftId}-${name}`}
                        className="w-full rounded-md border border-zinc-200 px-2 py-1 text-xs focus:border-amber-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="mb-2 flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleAdd(name)}
                      data-testid={`skipped-staple-add-${draftId}-${name}`}
                      className="flex-1 rounded-md bg-amber-600 px-2 py-1 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                    >
                      Add
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => close()}
                      data-testid={`skipped-staple-cancel-${draftId}-${name}`}
                      className="flex-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStop(name)}
                    className="block w-full border-t border-zinc-100 pt-2 text-left text-[11px] text-zinc-500 hover:text-zinc-800 disabled:opacity-50"
                  >
                    Stop treating as a staple
                  </button>
                </div>
              </>
            )}
          </div>
        );
      })}
      <Link
        href="/settings/memory"
        className="ml-auto text-[11px] font-medium text-amber-700 underline hover:text-amber-900"
      >
        Manage in Memory
      </Link>
    </div>
  );
}
