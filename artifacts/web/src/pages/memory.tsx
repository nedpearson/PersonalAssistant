import { useState } from "react";
import { Link } from "wouter";
import { Brain, Trash2, ArrowLeft, Pencil, Eraser } from "lucide-react";
import {
  useGetPersonalizationSummary,
  useDeleteLearnedPreference,
  useUpdateLearnedPreference,
  useForgetPantryStapleQuantity,
  getGetPersonalizationSummaryQueryKey,
  customFetch,
} from "@workspace/api-client-react";
import type {
  PersonalizationItem,
  PersonalizationSummary,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";

const SECTION_LABELS: Record<string, string> = {
  doordash: "DoorDash",
  navigation: "Navigation",
  meals: "Meals",
  grocery: "Grocery",
  family: "Family",
  learned: "Learned (voice + inferred)",
};

const SECTION_ORDER: (keyof PersonalizationSummary)[] = [
  "learned",
  "doordash",
  "navigation",
  "meals",
  "grocery",
  "family",
];

export default function MemoryPage() {
  const { data, isLoading, error, refetch } = useGetPersonalizationSummary();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const deleteLearned = useDeleteLearnedPreference();
  const updateLearned = useUpdateLearnedPreference();
  const forgetStapleQty = useForgetPantryStapleQuantity();

  const [pendingDelete, setPendingDelete] = useState<{
    item: PersonalizationItem;
  } | null>(null);
  const [editing, setEditing] = useState<{
    item: PersonalizationItem;
    label: string;
    valueText: string;
  } | null>(null);

  const totals = data?.totals;

  async function invalidate() {
    // Refresh both the summary page and any domain pages
    // (DoorDash favorites, navigation aliases, etc.) the user may visit next.
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: getGetPersonalizationSummaryQueryKey(),
      }),
      queryClient.invalidateQueries(),
    ]);
  }

  async function handleDelete(item: PersonalizationItem) {
    if (!item.deleteEndpoint) return;
    try {
      if (item.origin === "learned") {
        await deleteLearned.mutateAsync({ id: item.id });
      } else {
        await customFetch(item.deleteEndpoint, { method: "DELETE" });
      }
      toast({ title: "Forgotten", description: `Removed "${item.label}".` });
      await invalidate();
    } catch (err) {
      toast({
        title: "Couldn't delete",
        description:
          (err as { data?: { message?: string } })?.data?.message ?? String(err),
        variant: "destructive",
      });
    } finally {
      setPendingDelete(null);
    }
  }

  async function handleForgetStapleQuantity(item: PersonalizationItem) {
    const name = (item.metadata?.key as string | undefined) ?? item.label;
    if (!name) return;
    try {
      await forgetStapleQty.mutateAsync({ name });
      toast({
        title: "Cleared",
        description: `Forgot the remembered quantity for "${item.label}".`,
      });
      await invalidate();
    } catch (err) {
      toast({
        title: "Couldn't clear quantity",
        description:
          (err as { data?: { message?: string } })?.data?.message ?? String(err),
        variant: "destructive",
      });
    }
  }

  async function handleSaveEdit() {
    if (!editing) return;
    try {
      let parsed: unknown = editing.valueText;
      try {
        parsed = JSON.parse(editing.valueText);
      } catch {
        // keep as string
      }
      await updateLearned.mutateAsync({
        id: editing.item.id,
        data: { value: parsed, label: editing.label || null },
      });
      toast({ title: "Updated", description: "Memory updated." });
      await invalidate();
      setEditing(null);
    } catch (err) {
      toast({
        title: "Couldn't update",
        description:
          (err as { data?: { message?: string } })?.data?.message ?? String(err),
        variant: "destructive",
      });
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-zinc-200 bg-white px-6 py-4">
        <Link href="/settings" className="text-zinc-400 hover:text-zinc-600">
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100">
          <Brain className="h-4 w-4 text-zinc-600" />
        </div>
        <div className="flex-1">
          <h1 className="text-base font-semibold text-zinc-900">Memory & Personalization</h1>
          <p className="text-xs text-zinc-500">
            Everything LifeFlow has learned about you. View, edit, or delete anything.
          </p>
        </div>
        {totals ? (
          <span className="text-xs text-zinc-500">
            {totals.items} items in {totals.sections} sections
          </span>
        ) : null}
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-6">
        {isLoading ? <LoadingState label="Loading memory…" /> : null}
        {error ? (
          <ErrorState
            message="Couldn't load personalization data."
            onRetry={() => refetch()}
          />
        ) : null}

        {data && totals?.items === 0 ? (
          <EmptyState
            icon={<Brain className="h-10 w-10 text-zinc-300" />}
            title="No memories yet"
            description="As you use LifeFlow — saving favorites, voice commands, navigation aliases — they'll show up here for you to inspect."
          />
        ) : null}

        {data ? (
          <div className="space-y-8">
            {SECTION_ORDER.map((sectionKey) => {
              const items = data[sectionKey] as PersonalizationItem[] | undefined;
              if (!items || items.length === 0) return null;
              return (
                <section key={sectionKey}>
                  <div className="mb-3 flex items-baseline justify-between">
                    <h2 className="text-sm font-semibold text-zinc-800">
                      {SECTION_LABELS[sectionKey] ?? sectionKey}
                    </h2>
                    <span className="text-xs text-zinc-400">{items.length}</span>
                  </div>
                  <ul className="divide-y divide-zinc-100 overflow-hidden rounded-xl border border-zinc-200 bg-white">
                    {items.map((item) => {
                      const meta = item.metadata as
                        | {
                            lastQuantity?: number;
                            lastUnit?: string | null;
                          }
                        | undefined;
                      const hasRememberedQty =
                        item.category === "pantry_staple" &&
                        typeof meta?.lastQuantity === "number" &&
                        Number.isFinite(meta.lastQuantity);
                      const rememberedQtyText = hasRememberedQty
                        ? `${meta!.lastQuantity}${meta?.lastUnit ? ` ${meta.lastUnit}` : ""}`
                        : null;
                      return (
                        <li
                          key={`${sectionKey}-${item.id}`}
                          className="flex items-start gap-3 px-4 py-3"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-medium text-zinc-900">
                                {item.label}
                              </span>
                              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
                                {item.category}
                              </span>
                              {rememberedQtyText ? (
                                <span
                                  className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700"
                                  title="Pre-filled when you un-skip this staple"
                                >
                                  Remembers {rememberedQtyText}
                                </span>
                              ) : null}
                            </div>
                            {item.value !== undefined && item.value !== null ? (
                              <pre className="mt-1 whitespace-pre-wrap break-words text-xs text-zinc-500">
                                {typeof item.value === "string"
                                  ? item.value
                                  : JSON.stringify(item.value, null, 2)}
                              </pre>
                            ) : null}
                            <div className="mt-1 text-[10px] uppercase tracking-wide text-zinc-400">
                              via {item.source}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            {hasRememberedQty ? (
                              <button
                                type="button"
                                onClick={() => handleForgetStapleQuantity(item)}
                                disabled={forgetStapleQty.isPending}
                                className="rounded-md p-1.5 text-zinc-400 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-50"
                                aria-label={`Forget remembered quantity for ${item.label}`}
                                title="Forget remembered quantity"
                              >
                                <Eraser className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            {item.editable && item.origin === "learned" ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditing({
                                    item,
                                    label: item.label,
                                    valueText:
                                      typeof item.value === "string"
                                        ? item.value
                                        : JSON.stringify(item.value, null, 2),
                                  })
                                }
                                className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                                aria-label={`Edit ${item.label}`}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                            {item.deleteEndpoint ? (
                              <button
                                type="button"
                                onClick={() => setPendingDelete({ item })}
                                className="rounded-md p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600"
                                aria-label={`Forget ${item.label}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Forget this?"
        description={
          pendingDelete
            ? `LifeFlow will no longer remember "${pendingDelete.item.label}". This can't be undone.`
            : ""
        }
        confirmLabel="Forget it"
        onConfirm={() => pendingDelete && handleDelete(pendingDelete.item)}
      />

      {editing ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
          onClick={() => setEditing(null)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-semibold text-zinc-900">Edit memory</h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              {editing.item.category} · {editing.item.id}
            </p>
            <label className="mt-4 block text-xs font-medium text-zinc-700">Label</label>
            <input
              value={editing.label}
              onChange={(e) => setEditing({ ...editing, label: e.target.value })}
              className="mt-1 w-full rounded-md border border-zinc-300 px-2 py-1.5 text-sm"
            />
            <label className="mt-3 block text-xs font-medium text-zinc-700">
              Value (string or JSON)
            </label>
            <textarea
              value={editing.valueText}
              onChange={(e) => setEditing({ ...editing, valueText: e.target.value })}
              rows={6}
              className="mt-1 w-full rounded-md border border-zinc-300 px-2 py-1.5 font-mono text-xs"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                onClick={() => setEditing(null)}
                className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                disabled={updateLearned.isPending}
                className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
