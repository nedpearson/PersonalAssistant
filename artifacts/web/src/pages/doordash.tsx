import { useState, useEffect } from "react";
import { Truck, ExternalLink, ShoppingCart, Store, Clock, Check, Pencil, Sparkles, RefreshCw, Loader2 } from "lucide-react";
import { Link } from "wouter";
import { useGetDoorDashGroceryItems, useGetDoorDashPreferredStore, useSetDoorDashPreferredStore, useCreateDoorDashHandoff, useListDoorDashDrafts, useAddItemToDoorDashDraft, useRemovePantryStaple, useListPantryStaples, useReorderLastDoorDash } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";

export default function DoorDashPage() {
  const { toast } = useToast();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingStore, setEditingStore] = useState(false);
  const [storeInput, setStoreInput] = useState("");
  const [reorderingDraftId, setReorderingDraftId] = useState<string | null>(null);
  const reorderMutation = useReorderLastDoorDash();

  const { data: groceryData, isLoading: groceryLoading } = useGetDoorDashGroceryItems();

  useEffect(() => {
    if (groceryData?.items) {
      setSelectedIds(new Set(groceryData.items.map((i) => i.id)));
    }
  }, [groceryData]);

  const { data: storeData, refetch: refetchStore } = useGetDoorDashPreferredStore();
  const setStore = useSetDoorDashPreferredStore();
  const createHandoff = useCreateDoorDashHandoff();
  const { data: draftsData, refetch: refetchDrafts } = useListDoorDashDrafts();
  const addItemToDraft = useAddItemToDoorDashDraft();
  const removeStaple = useRemovePantryStaple();
  const { data: staplesData, refetch: refetchStaples } = useListPantryStaples();
  const [openStaple, setOpenStaple] = useState<{ draftId: string; name: string } | null>(null);
  const [stapleQty, setStapleQty] = useState("1");
  const [stapleUnit, setStapleUnit] = useState("");

  function normalizeStapleName(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 64);
  }

  function lookupRemembered(name: string): { qty: string; unit: string } {
    const norm = normalizeStapleName(name);
    const match = staplesData?.staples?.find((s) => s.name === norm);
    return {
      qty:
        match?.lastQuantity != null && match.lastQuantity > 0
          ? String(match.lastQuantity)
          : "1",
      unit: match?.lastUnit ?? "",
    };
  }

  function openStapleEditor(draftId: string, name: string) {
    const remembered = lookupRemembered(name);
    setOpenStaple({ draftId, name });
    setStapleQty(remembered.qty);
    setStapleUnit(remembered.unit);
  }

  function closeStapleEditor() {
    setOpenStaple(null);
    setStapleQty("1");
    setStapleUnit("");
  }

  async function handleAddStapleToDraft(draftId: string, name: string) {
    const qtyNum = Number(stapleQty);
    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      toast({ title: "Quantity must be greater than 0", variant: "destructive" });
      return;
    }
    const unitTrimmed = stapleUnit.trim();
    try {
      await addItemToDraft.mutateAsync({
        draftId,
        data: {
          name,
          quantity: qtyNum,
          unit: unitTrimmed === "" ? null : unitTrimmed,
        },
      });
      await Promise.all([refetchDrafts(), refetchStaples()]);
      closeStapleEditor();
      toast({ title: `Added ${name} to draft` });
    } catch {
      toast({ title: "Couldn't add to draft", variant: "destructive" });
    }
  }

  async function handleReorderDraft(draftId: string) {
    if (reorderingDraftId) return;
    setReorderingDraftId(draftId);
    try {
      const result = await reorderMutation.mutateAsync({ data: { draftId } });
      await refetchDrafts();
      toast({ title: "New draft created — opening DoorDash…" });
      if (result?.deepLinkUrl) {
        window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      toast({ title: "Couldn't reorder this order", variant: "destructive" });
    } finally {
      setReorderingDraftId(null);
    }
  }

  async function handleStopTreatingAsStaple(name: string) {
    try {
      await removeStaple.mutateAsync({ name: encodeURIComponent(name) });
      await Promise.all([refetchDrafts(), refetchStaples()]);
      closeStapleEditor();
      toast({ title: `Won't skip ${name} anymore` });
    } catch {
      toast({ title: "Couldn't update memory", variant: "destructive" });
    }
  }

  const items = groceryData?.items ?? [];
  const preferredStore = storeData;

  function toggleItem(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((i) => i.id)));
    }
  }

  async function saveStore() {
    const trimmed = storeInput.trim();
    if (!trimmed) return;
    const isUrl = trimmed.startsWith("http");
    await setStore.mutateAsync({
      data: isUrl
        ? { storeUrl: trimmed, storeName: undefined, storeId: undefined }
        : { storeName: trimmed, storeUrl: undefined, storeId: undefined },
    });
    await refetchStore();
    setEditingStore(false);
    setStoreInput("");
    toast({ title: "Store saved" });
  }

  async function openInDoorDash() {
    const chosen = items.filter((i) => selectedIds.has(i.id));
    if (chosen.length === 0) {
      toast({ title: "Select at least one item", variant: "destructive" });
      return;
    }
    try {
      const result = await createHandoff.mutateAsync({
        data: {
          storeName: preferredStore?.storeName ?? undefined,
          storeId: preferredStore?.storeId ?? undefined,
          storeUrl: preferredStore?.storeUrl ?? undefined,
          items: chosen.map((i) => ({
            groceryItemId: i.id,
            name: i.name,
            quantity: i.quantity ?? 1,
            unit: i.unit ?? undefined,
          })),
        },
      });
      await refetchDrafts();
      window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
      toast({
        title: "Opening DoorDash",
        description: `${chosen.length} item${chosen.length !== 1 ? "s" : ""} ready to add`,
      });
    } catch {
      toast({ title: "Failed to create order", variant: "destructive" });
    }
  }

  const drafts = draftsData?.drafts ?? [];
  const allSelected = items.length > 0 && selectedIds.size === items.length;

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
            <Truck className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">DoorDash</h1>
            <p className="text-xs text-zinc-500">Order from your grocery list</p>
          </div>
        </div>
        <button
          onClick={openInDoorDash}
          disabled={createHandoff.isPending || selectedIds.size === 0}
          className="flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          {createHandoff.isPending ? "Opening…" : "Open in DoorDash"}
        </button>
      </div>

      <div className="flex-1 overflow-auto px-6 py-6 space-y-4">
        {/* Preferred store */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-zinc-400" />
              <h2 className="text-sm font-semibold text-zinc-800">Preferred store</h2>
            </div>
            <button
              onClick={() => {
                setEditingStore(true);
                setStoreInput(
                  preferredStore?.storeUrl ?? preferredStore?.storeName ?? ""
                );
              }}
              className="flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-800"
            >
              <Pencil className="h-3 w-3" />
              Edit
            </button>
          </div>
          <div className="px-5 py-4">
            {editingStore ? (
              <div className="flex gap-2">
                <input
                  autoFocus
                  value={storeInput}
                  onChange={(e) => setStoreInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && saveStore()}
                  placeholder="Store name or DoorDash store URL"
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-1.5 text-sm focus:border-red-400 focus:outline-none"
                />
                <button
                  onClick={saveStore}
                  disabled={setStore.isPending}
                  className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  onClick={() => setEditingStore(false)}
                  className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
                >
                  Cancel
                </button>
              </div>
            ) : preferredStore?.storeName || preferredStore?.storeUrl ? (
              <p className="text-sm text-zinc-700">
                {preferredStore.storeUrl
                  ? <a href={preferredStore.storeUrl} target="_blank" rel="noopener noreferrer" className="text-red-500 underline underline-offset-2 break-all">{preferredStore.storeUrl}</a>
                  : preferredStore.storeName}
              </p>
            ) : (
              <p className="text-sm text-zinc-400 italic">
                No store saved — we'll open DoorDash search. Click Edit to set a store.
              </p>
            )}
          </div>
        </div>

        {/* Grocery items */}
        <div className="rounded-xl border border-zinc-200 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-zinc-400" />
              <h2 className="text-sm font-semibold text-zinc-800">
                Grocery list{" "}
                <span className="font-normal text-zinc-400">({selectedIds.size} selected)</span>
              </h2>
            </div>
            {items.length > 0 && (
              <button onClick={toggleAll} className="text-xs text-zinc-500 hover:text-zinc-800">
                {allSelected ? "Deselect all" : "Select all"}
              </button>
            )}
          </div>

          {groceryLoading ? (
            <div className="px-5 py-8 text-center text-sm text-zinc-400">Loading…</div>
          ) : items.length === 0 ? (
            <div className="px-5 py-8 text-center">
              <ShoppingCart className="mx-auto mb-2 h-6 w-6 text-zinc-300" />
              <p className="text-sm text-zinc-500">Your grocery list is empty</p>
              <p className="text-xs text-zinc-400 mt-1">Add items to your grocery list to order via DoorDash</p>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {items.map((item) => {
                const checked = selectedIds.has(item.id);
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => toggleItem(item.id)}
                      className="flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-zinc-50 transition-colors"
                    >
                      <div
                        className={`flex h-4.5 w-4.5 flex-shrink-0 items-center justify-center rounded border transition-colors ${
                          checked ? "border-red-500 bg-red-500" : "border-zinc-300 bg-white"
                        }`}
                        style={{ minWidth: 18, minHeight: 18 }}
                      >
                        {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-zinc-800 truncate">{item.name}</p>
                        {item.categoryName && (
                          <p className="text-xs text-zinc-400">{item.categoryName}</p>
                        )}
                      </div>
                      <span className="text-xs text-zinc-500 shrink-0">
                        {item.quantity !== 1 || item.unit
                          ? `${item.quantity}${item.unit ? ` ${item.unit}` : ""}`
                          : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Order history */}
        {drafts.length > 0 && (
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-5 py-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-zinc-400" />
                <h2 className="text-sm font-semibold text-zinc-800">Recent orders sent to DoorDash</h2>
              </div>
              <Link
                href="/doordash/order-history"
                className="text-xs font-medium text-red-500 hover:text-red-600"
                data-testid="link-all-past-orders"
              >
                View all past orders →
              </Link>
            </div>
            <ul className="divide-y divide-zinc-100">
              {drafts.map((draft) => {
                const isReordering = reorderingDraftId === draft.id;
                return (
                <li key={draft.id} className="px-5 py-3" data-testid={`recent-draft-row-${draft.id}`}>
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-zinc-800">
                      {draft.storeName ?? "DoorDash"}
                    </p>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReorderDraft(draft.id)}
                        disabled={isReordering || reorderingDraftId !== null}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                        data-testid={`recent-draft-reorder-${draft.id}`}
                      >
                        {isReordering ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3 w-3" />
                        )}
                        {isReordering ? "Reordering…" : "Reorder"}
                      </button>
                      <p className="text-xs text-zinc-400">
                        {formatDistanceToNow(new Date(draft.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                  </div>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {draft.items.map((i) => i.name).join(", ")}
                  </p>
                  {draft.skippedStaples && draft.skippedStaples.length > 0 && (
                    <div
                      className="mt-2 flex flex-wrap items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5"
                      data-testid={`draft-skipped-staples-${draft.id}`}
                    >
                      <Sparkles className="h-3 w-3 text-amber-600" />
                      <span className="text-[11px] font-medium text-amber-800">
                        You usually have this — skipped:
                      </span>
                      {draft.skippedStaples.map((name) => {
                        const isOpen =
                          openStaple?.draftId === draft.id && openStaple?.name === name;
                        const busy = addItemToDraft.isPending || removeStaple.isPending;
                        return (
                          <div key={name} className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                isOpen ? closeStapleEditor() : openStapleEditor(draft.id, name)
                              }
                              data-testid={`skipped-staple-chip-${draft.id}-${name}`}
                              className={`rounded-full bg-white px-2 py-0.5 text-[11px] text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100 hover:ring-amber-300 transition-colors ${
                                isOpen ? "ring-amber-400" : ""
                              }`}
                            >
                              {name}
                            </button>
                            {isOpen && (
                              <>
                                <div
                                  className="fixed inset-0 z-10"
                                  onClick={() => closeStapleEditor()}
                                />
                                <div
                                  className="absolute left-0 top-full z-20 mt-1 w-64 rounded-md border border-zinc-200 bg-white p-3 shadow-lg"
                                  data-testid={`skipped-staple-menu-${draft.id}-${name}`}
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
                                        value={stapleQty}
                                        onChange={(e) => setStapleQty(e.target.value)}
                                        data-testid={`skipped-staple-qty-${draft.id}-${name}`}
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
                                        value={stapleUnit}
                                        onChange={(e) => setStapleUnit(e.target.value)}
                                        data-testid={`skipped-staple-unit-${draft.id}-${name}`}
                                        className="w-full rounded-md border border-zinc-200 px-2 py-1 text-xs focus:border-amber-400 focus:outline-none"
                                      />
                                    </div>
                                  </div>
                                  <div className="mb-2 flex gap-2">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleAddStapleToDraft(draft.id, name)}
                                      data-testid={`skipped-staple-add-${draft.id}-${name}`}
                                      className="flex-1 rounded-md bg-amber-600 px-2 py-1 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                                    >
                                      Add
                                    </button>
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => closeStapleEditor()}
                                      data-testid={`skipped-staple-cancel-${draft.id}-${name}`}
                                      className="flex-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleStopTreatingAsStaple(name)}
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
                  )}
                </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
