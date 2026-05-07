import { useMemo, useState } from "react";
import { Camera, Upload, Package, Plus, Trash2, Pencil, Check, X, Sparkles, CheckCircle2, AlertCircle, ChevronRight } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListFridgeScans,
  useListPantryItems,
  useCreatePantryItem,
  useUpdatePantryItem,
  useDeletePantryItem,
  useListPantryStaples,
  useAddPantryStaple,
  useRemovePantryStaple,
  useListLearnedPreferences,
  useCreateLearnedPreference,
  useDeleteLearnedPreference,
  useGetFridgeScan,
  useConfirmScanItem,
  useRejectScanItem,
  getListPantryItemsQueryKey,
  getListPantryStaplesQueryKey,
  getListLearnedPreferencesQueryKey,
  getListFridgeScansQueryKey,
  getGetFridgeScanQueryKey,
} from "@workspace/api-client-react";
import type { PantryItemDetail, PantryStaple, FridgeDetectedItem } from "@workspace/api-client-react";
import { DetailDrawer } from "@/components/DetailDrawer";

const STAPLES_DISMISS_CATEGORY = "ui";
const STAPLES_DISMISS_KEY = "staples_suggestions_dismissed";
const STAPLES_DISMISS_PARAMS = { category: STAPLES_DISMISS_CATEGORY };
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { AuthImage } from "@/components/AuthImage";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { format, parseISO } from "date-fns";

const SUGGESTED_STAPLES = [
  "Salt",
  "Pepper",
  "Olive oil",
  "Sugar",
  "Flour",
  "Butter",
  "Water",
] as const;

const LOCATIONS = ["pantry", "fridge", "freezer"] as const;
type Location = (typeof LOCATIONS)[number];

const LOCATION_COLORS: Record<Location, string> = {
  fridge: "bg-blue-50 text-blue-700 border-blue-200",
  pantry: "bg-amber-50 text-amber-700 border-amber-200",
  freezer: "bg-indigo-50 text-indigo-700 border-indigo-200",
};

function AddItemForm({ onClose }: { onClose: () => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { mutateAsync, isPending } = useCreatePantryItem();
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const [location, setLocation] = useState<Location>("fridge");
  const [category, setCategory] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      await mutateAsync({
        data: {
          name: name.trim(),
          quantity: parseFloat(qty) || 1,
          unit: unit.trim() || undefined,
          location,
          category: category.trim() || undefined,
        },
      });
      await qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
      toast({ title: `"${name}" added to ${location}` });
      onClose();
    } catch {
      toast({ title: "Failed to add item", variant: "destructive" });
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
      <h3 className="text-sm font-semibold text-zinc-800">Add pantry item</h3>
      <div className="grid grid-cols-2 gap-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Item name *"
          required
          className="col-span-2 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        />
        <input
          type="number"
          min="0"
          step="0.1"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder="Quantity"
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        />
        <input
          value={unit}
          onChange={(e) => setUnit(e.target.value)}
          placeholder="Unit (oz, lbs, cups…)"
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        />
        <select
          value={location}
          onChange={(e) => setLocation(e.target.value as Location)}
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        >
          {LOCATIONS.map((l) => <option key={l} value={l}>{l.charAt(0).toUpperCase() + l.slice(1)}</option>)}
        </select>
        <input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="Category (optional)"
          className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        />
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="submit"
          disabled={isPending || !name.trim()}
          className="rounded-lg bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
        >
          {isPending ? "Adding…" : "Add item"}
        </button>
        <button type="button" onClick={onClose} className="text-sm text-zinc-500 hover:text-zinc-800">
          Cancel
        </button>
      </div>
    </form>
  );
}

function PantryItemRow({ item }: { item: PantryItemDetail }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [qty, setQty] = useState(String(item.quantity));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { mutateAsync: update, isPending: updating } = useUpdatePantryItem();
  const { mutateAsync: deleteItem, isPending: deleting } = useDeletePantryItem();

  async function handleUpdateQty() {
    try {
      await update({ id: item.id, data: { quantity: parseFloat(qty) || item.quantity } });
      await qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
      setEditing(false);
    } catch {
      toast({ title: "Failed to update", variant: "destructive" });
    }
  }

  async function handleDelete() {
    try {
      await deleteItem({ id: item.id });
      await qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
      toast({ title: `"${item.name}" removed` });
    } catch {
      toast({ title: "Failed to remove", variant: "destructive" });
    }
  }

  const expired = item.expiresOn && new Date(item.expiresOn) < new Date();

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-50 last:border-0">
        <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold border", LOCATION_COLORS[item.location as Location] ?? "bg-zinc-50 text-zinc-500 border-zinc-200")}>
          {item.location[0]?.toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", expired ? "text-red-600" : "text-zinc-900")}>
            {item.name}
            {expired && <span className="ml-1.5 text-xs text-red-400">expired</span>}
          </p>
          <p className="text-xs text-zinc-500">
            {item.category ? `${item.category} · ` : ""}
            {item.expiresOn ? `Expires ${format(parseISO(item.expiresOn), "MMM d")}` : "No expiry"}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {editing ? (
            <>
              <input
                type="number"
                min="0"
                step="0.1"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-16 rounded border border-zinc-200 px-2 py-1 text-xs text-center outline-none focus:border-teal-400"
                autoFocus
              />
              <span className="text-xs text-zinc-500">{item.unit ?? ""}</span>
              <button onClick={handleUpdateQty} disabled={updating} className="text-teal-600 hover:text-teal-800 transition-colors">
                <Check className="h-3.5 w-3.5" />
              </button>
              <button onClick={() => { setEditing(false); setQty(String(item.quantity)); }} className="text-zinc-400 hover:text-zinc-600 transition-colors">
                <X className="h-3.5 w-3.5" />
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setEditing(true)} className="flex items-center gap-1 rounded-lg border border-zinc-200 px-2 py-1 text-xs text-zinc-600 hover:border-teal-400 hover:text-teal-700 transition-colors">
                <span className="font-medium">{item.quantity}</span>
                {item.unit && <span className="text-zinc-400">{item.unit}</span>}
                <Pencil className="h-2.5 w-2.5" />
              </button>
              <button
                onClick={() => setConfirmOpen(true)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-500 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Remove from pantry"
        description={`Remove "${item.name}" from your pantry?`}
        confirmLabel="Remove"
        onConfirm={handleDelete}
        destructive
      />
    </>
  );
}

function StaplesSection() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data, isLoading, error, refetch } = useListPantryStaples();
  const { mutateAsync: addStaple, isPending: adding } = useAddPantryStaple();
  const { mutateAsync: removeStaple } = useRemovePantryStaple();
  const [name, setName] = useState("");
  const [pendingRemove, setPendingRemove] = useState<PantryStaple | null>(null);

  const staples = data?.staples ?? [];

  const learnedQ = useListLearnedPreferences(STAPLES_DISMISS_PARAMS);
  const dismissedItem = useMemo(
    () =>
      (learnedQ.data?.items ?? []).find(
        (p) => p.key === STAPLES_DISMISS_KEY && p.value?.value === true,
      ),
    [learnedQ.data],
  );
  const suggestionsDismissed = !!dismissedItem;
  const dismissReady = !learnedQ.isLoading;
  const { mutate: setDismissedFlag } = useCreateLearnedPreference();
  const { mutate: deleteLearnedPref, isPending: restoringSuggestions } =
    useDeleteLearnedPreference();
  const [pendingSuggestion, setPendingSuggestion] = useState<string | null>(null);
  const stapleNameSet = useMemo(
    () => new Set(staples.map((s) => s.name.toLowerCase().trim())),
    [staples],
  );
  const visibleSuggestions = useMemo(
    () =>
      SUGGESTED_STAPLES.filter(
        (label) => !stapleNameSet.has(label.toLowerCase().trim()),
      ),
    [stapleNameSet],
  );
  const showSuggestions =
    !isLoading &&
    !error &&
    dismissReady &&
    !suggestionsDismissed &&
    staples.length === 0 &&
    visibleSuggestions.length > 0;

  function restoreSuggestions() {
    if (!dismissedItem) return;
    deleteLearnedPref(
      { id: dismissedItem.id },
      {
        onSuccess: () => {
          void qc.invalidateQueries({
            queryKey: getListLearnedPreferencesQueryKey(STAPLES_DISMISS_PARAMS),
          });
          toast({ title: "Staple suggestions back on" });
        },
        onError: () => {
          toast({ title: "Couldn't restore suggestions", variant: "destructive" });
        },
      },
    );
  }

  function dismissSuggestions() {
    setDismissedFlag(
      {
        data: {
          category: STAPLES_DISMISS_CATEGORY,
          key: STAPLES_DISMISS_KEY,
          value: true,
          label: "Dismissed staple-suggestion chips",
        },
      },
      {
        onSuccess: () => {
          void qc.invalidateQueries({
            queryKey: getListLearnedPreferencesQueryKey(STAPLES_DISMISS_PARAMS),
          });
        },
      },
    );
  }

  async function handleAddSuggestion(label: string) {
    if (pendingSuggestion) return;
    setPendingSuggestion(label);
    try {
      await addStaple({ data: { name: label } });
      await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
      toast({ title: `"${label}" marked as a staple` });
    } catch {
      toast({ title: "Failed to add staple", variant: "destructive" });
    } finally {
      setPendingSuggestion(null);
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      await addStaple({ data: { name: trimmed } });
      await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
      setName("");
      toast({ title: `"${trimmed}" marked as a staple` });
    } catch {
      toast({ title: "Failed to add staple", variant: "destructive" });
    }
  }

  async function handleRemove(staple: PantryStaple) {
    try {
      await removeStaple({ name: staple.name });
      await qc.invalidateQueries({ queryKey: getListPantryStaplesQueryKey() });
      toast({ title: `"${staple.label}" is no longer a staple` });
    } catch {
      toast({ title: "Failed to remove staple", variant: "destructive" });
    } finally {
      setPendingRemove(null);
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-white">
      <div className="border-b border-zinc-100 px-5 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-amber-500" />
          <p className="text-sm font-semibold text-zinc-800">Pantry staples</p>
        </div>
        <p className="mt-0.5 text-xs text-zinc-400">
          Items you usually have on hand. Meal previews skip these by default — add salt, oil, pepper, sugar, etc.
        </p>
      </div>
      <form onSubmit={handleAdd} className="flex items-center gap-2 border-b border-zinc-100 px-5 py-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add a staple (e.g. olive oil)"
          className="flex-1 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-teal-400 focus:ring-2 focus:ring-teal-100"
        />
        <button
          type="submit"
          disabled={adding || !name.trim()}
          className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          {adding ? "Adding…" : "Add staple"}
        </button>
      </form>
      {dismissReady && suggestionsDismissed && visibleSuggestions.length > 0 ? (
        <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-5 py-2.5">
          <p className="text-[11px] text-zinc-500">
            Staple suggestions are hidden.
          </p>
          <button
            onClick={restoreSuggestions}
            disabled={restoringSuggestions}
            className="text-[11px] font-medium text-teal-700 hover:text-teal-800 disabled:opacity-50 transition-colors"
          >
            {restoringSuggestions ? "Restoring…" : "Show suggestions again"}
          </button>
        </div>
      ) : null}
      {showSuggestions ? (
        <div className="border-b border-zinc-100 px-5 py-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
              Quick add common staples
            </p>
            <button
              onClick={dismissSuggestions}
              className="text-[11px] text-zinc-400 hover:text-zinc-600 transition-colors"
            >
              Dismiss
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {visibleSuggestions.map((label) => {
              const isPending = pendingSuggestion === label;
              return (
                <button
                  key={label}
                  onClick={() => handleAddSuggestion(label)}
                  disabled={!!pendingSuggestion}
                  className="flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 hover:bg-amber-100 hover:border-amber-300 disabled:opacity-50 transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  {isPending ? "Adding…" : label}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      {isLoading ? (
        <LoadingState label="Loading staples…" className="py-6" />
      ) : error ? (
        <ErrorState message="Failed to load staples." onRetry={() => void refetch()} />
      ) : staples.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-5 w-5 text-zinc-400" />}
          title="No staples yet"
          description="Add ingredients you always have so meal previews don't bother asking about them."
          className="py-8"
        />
      ) : (
        <ul className="divide-y divide-zinc-50">
          {staples.map((s) => (
            <li key={s.name} className="flex items-center gap-3 px-5 py-2.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm text-zinc-900">{s.label}</p>
                {s.occurrences > 1 ? (
                  <p className="text-[11px] text-zinc-400">Skipped {s.occurrences}×</p>
                ) : null}
              </div>
              <button
                onClick={() => setPendingRemove(s)}
                className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-500 transition-colors"
                aria-label={`Remove ${s.label} from staples`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!pendingRemove}
        onOpenChange={(open) => !open && setPendingRemove(null)}
        title="Remove staple?"
        description={
          pendingRemove
            ? `Meal previews will start asking about "${pendingRemove.label}" again.`
            : ""
        }
        confirmLabel="Remove"
        onConfirm={() => pendingRemove && handleRemove(pendingRemove)}
        destructive
      />
    </div>
  );
}

function isAutoAdded(d: FridgeDetectedItem): boolean {
  return !!d.pantryItemId;
}

function confidenceLabel(c: number | null | undefined): string {
  if (c === null || c === undefined) return "—";
  return `${Math.round(c * 100)}%`;
}

function DetectedItemRow({ scanId, item }: { scanId: string; item: FridgeDetectedItem }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const confirmMutation = useConfirmScanItem();
  const rejectMutation = useRejectScanItem();
  const autoAdded = isAutoAdded(item);

  function invalidateAfterChange() {
    void qc.invalidateQueries({ queryKey: getGetFridgeScanQueryKey(scanId) });
    void qc.invalidateQueries({ queryKey: getListPantryItemsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListFridgeScansQueryKey() });
  }

  async function handleAccept() {
    try {
      await confirmMutation.mutateAsync({
        id: scanId,
        itemId: item.id,
        data: {
          quantity: item.estimatedQuantity ?? 1,
          unit: item.unit ?? null,
        },
      });
      invalidateAfterChange();
      toast({ title: `"${item.name}" added to pantry` });
    } catch {
      toast({ title: "Couldn't add item", variant: "destructive" });
    }
  }

  async function handleReject() {
    try {
      await rejectMutation.mutateAsync({ id: scanId, itemId: item.id });
      invalidateAfterChange();
      toast({ title: `Dismissed "${item.name}"` });
    } catch {
      toast({ title: "Couldn't dismiss item", variant: "destructive" });
    }
  }

  const busy = confirmMutation.isPending || rejectMutation.isPending;

  const meta = [
    item.category,
    item.estimatedQuantity != null
      ? `${item.estimatedQuantity}${item.unit ? ` ${item.unit}` : ""}`
      : item.unit,
    `Confidence ${confidenceLabel(item.confidence)}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="space-y-2 border-t border-zinc-100 px-5 py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-zinc-900">{item.name}</p>
          <p className="mt-0.5 text-xs text-zinc-500">{meta}</p>
        </div>
        <div
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
            autoAdded
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-amber-200 bg-amber-50 text-amber-700",
          )}
        >
          {autoAdded ? (
            <CheckCircle2 className="h-3 w-3" />
          ) : (
            <AlertCircle className="h-3 w-3" />
          )}
          {autoAdded ? "Added to pantry" : "Needs review"}
        </div>
      </div>
      {!autoAdded ? (
        <div className="flex gap-2">
          <button
            onClick={handleAccept}
            disabled={busy}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50 transition-colors"
          >
            <Plus className="h-3 w-3" />
            {confirmMutation.isPending ? "Adding…" : "Add to pantry"}
          </button>
          <button
            onClick={handleReject}
            disabled={busy}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 transition-colors"
          >
            <X className="h-3 w-3" />
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ScanDetailDrawer({
  scanId,
  open,
  onClose,
}: {
  scanId: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const detailQuery = useGetFridgeScan(
    scanId ?? "",
    {
      query: {
        queryKey: getGetFridgeScanQueryKey(scanId ?? ""),
        enabled: !!scanId && open,
      },
    },
  );

  const data = detailQuery.data;
  const detected = data?.detectedItems ?? [];
  const autoAddedCount = detected.filter(isAutoAdded).length;
  const reviewCount = detected.length - autoAddedCount;

  const subtitle = data?.scan
    ? `${format(new Date(data.scan.scannedAt), "MMM d, h:mm a")}${
        data.scan.visionModel ? ` · ${data.scan.visionModel}` : ""
      }`
    : undefined;

  return (
    <DetailDrawer open={open} onClose={onClose} title="Scan details" subtitle={subtitle}>
      <div className="space-y-4 p-5">
        {detailQuery.isLoading ? (
          <LoadingState label="Loading scan…" className="py-8" />
        ) : detailQuery.isError || !data ? (
          <ErrorState
            message="Couldn't load this scan."
            onRetry={() => void detailQuery.refetch()}
          />
        ) : (
          <>
            {data.scan.imageUrl ? (
              <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50">
                <AuthImage
                  src={data.scan.imageUrl}
                  alt="Fridge scan photo"
                  className="block w-full max-h-80 object-contain"
                  fallback={
                    <div className="flex aspect-[4/3] flex-col items-center justify-center text-zinc-400">
                      <Camera className="h-8 w-8" />
                      <p className="mt-2 text-xs">Photo unavailable</p>
                    </div>
                  }
                />
              </div>
            ) : null}

            {data.scan.summary ? (
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700">
                {data.scan.summary}
              </div>
            ) : null}

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-center">
                <p className="text-lg font-semibold text-emerald-700">{autoAddedCount}</p>
                <p className="text-[11px] text-emerald-700">Auto-added</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-center">
                <p className="text-lg font-semibold text-amber-700">{reviewCount}</p>
                <p className="text-[11px] text-amber-700">Need review</p>
              </div>
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-center">
                <p className="text-lg font-semibold text-zinc-800">{detected.length}</p>
                <p className="text-[11px] text-zinc-500">Detected</p>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white">
              <div className="border-b border-zinc-100 px-5 py-3">
                <p className="text-sm font-semibold text-zinc-800">Detected items</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  High-confidence detections were added to your pantry automatically. Review the rest and accept the ones you have.
                </p>
              </div>
              {detected.length === 0 ? (
                <EmptyState
                  icon={<Camera className="h-5 w-5 text-zinc-400" />}
                  title="Nothing detected"
                  description="This scan didn't surface any items."
                  className="py-8"
                />
              ) : (
                <div>
                  {detected.map((item) => (
                    <DetectedItemRow key={item.id} scanId={data.scan.id} item={item} />
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </DetailDrawer>
  );
}

export default function FridgeScannerPage() {
  const [activeTab, setActiveTab] = useState<Location>("fridge");
  const [showAdd, setShowAdd] = useState(false);
  const [openScanId, setOpenScanId] = useState<string | null>(null);

  const { data: pantryData, isLoading: pantryLoading, error: pantryError, refetch: refetchPantry } = useListPantryItems({ location: activeTab });
  const { data: scansData, isLoading: scansLoading } = useListFridgeScans();

  const items = pantryData?.items ?? [];
  const scans = scansData?.scans ?? [];

  return (
    <div className="flex h-full flex-col">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-50">
            <Camera className="h-5 w-5 text-teal-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">Fridge Scanner</h1>
            <p className="text-xs text-zinc-500">Track pantry, fridge, and freezer items</p>
          </div>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-700 transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Item
        </button>
      </div>

      {/* Location tabs */}
      <div className="flex gap-1 border-b border-zinc-100 bg-white px-6 py-2">
        {LOCATIONS.map((loc) => (
          <button
            key={loc}
            onClick={() => setActiveTab(loc)}
            className={cn(
              "rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition-colors",
              activeTab === loc ? "bg-teal-600 text-white" : "text-zinc-600 hover:bg-zinc-100",
            )}
          >
            {loc}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto px-6 py-5">
        <div className="mx-auto max-w-2xl space-y-5">
          {showAdd && <AddItemForm onClose={() => setShowAdd(false)} />}

          {/* Staples */}
          <StaplesSection />

          {/* Items list */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800 capitalize">{activeTab} items</h2>
              <span className="text-xs text-zinc-400">{items.length} item{items.length !== 1 ? "s" : ""}</span>
            </div>
            {pantryLoading ? (
              <LoadingState label={`Loading ${activeTab} items…`} className="py-8" />
            ) : pantryError ? (
              <ErrorState message={`Failed to load ${activeTab} items.`} onRetry={() => void refetchPantry()} />
            ) : items.length === 0 ? (
              <EmptyState
                icon={<Package className="h-6 w-6 text-zinc-400" />}
                title={`No ${activeTab} items`}
                description={`Add items to your ${activeTab} to track what you have on hand.`}
                action={
                  <button
                    onClick={() => setShowAdd(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add item
                  </button>
                }
                className="py-10"
              />
            ) : (
              <div>
                {items.map((item) => <PantryItemRow key={item.id} item={item} />)}
                <div className="px-4 py-3 border-t border-zinc-50">
                  <button
                    onClick={() => setShowAdd(true)}
                    className="flex items-center gap-1.5 text-xs text-teal-600 hover:text-teal-800 font-medium transition-colors"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add another item
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Recent scans */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="border-b border-zinc-100 px-5 py-3">
              <p className="text-sm font-semibold text-zinc-800">Recent AI scans</p>
              <p className="text-xs text-zinc-400 mt-0.5">Scans use computer vision to detect items and add them automatically</p>
            </div>
            {scansLoading ? (
              <LoadingState label="Loading scans…" className="py-6" />
            ) : scans.length === 0 ? (
              <div className="space-y-4 p-5">
                <EmptyState
                  icon={<Camera className="h-5 w-5 text-zinc-400" />}
                  title="No scans yet"
                  description={'Use the voice command "scan my fridge" or the mobile app to start an AI scan.'}
                  className="py-6"
                />
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-start gap-2 rounded-lg border border-zinc-100 bg-zinc-50 p-3 text-xs text-zinc-600">
                    <Camera className="h-4 w-4 mt-0.5 shrink-0 text-teal-500" />
                    <div>
                      <p className="font-medium text-zinc-700">AI-powered recognition</p>
                      <p className="text-zinc-500 mt-0.5">Detects fruits, vegetables, and packaged goods</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 rounded-lg border border-zinc-100 bg-zinc-50 p-3 text-xs text-zinc-600">
                    <Package className="h-4 w-4 mt-0.5 shrink-0 text-teal-500" />
                    <div>
                      <p className="font-medium text-zinc-700">Auto-adds to pantry</p>
                      <p className="text-zinc-500 mt-0.5">High-confidence items added instantly; review others</p>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                {scans.slice(0, 5).map((scan) => (
                  <button
                    key={scan.id}
                    onClick={() => setOpenScanId(scan.id)}
                    className="flex w-full items-center gap-3 px-5 py-3.5 border-b border-zinc-50 last:border-0 text-left hover:bg-zinc-50 transition-colors"
                  >
                    {scan.imageUrl ? (
                      <AuthImage
                        src={scan.imageUrl}
                        alt="Fridge scan photo"
                        className="h-12 w-12 shrink-0 rounded-lg object-cover border border-zinc-200 bg-zinc-50"
                        fallback={
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-zinc-200">
                            <Camera className="h-4 w-4 text-teal-500" />
                          </div>
                        }
                      />
                    ) : (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-teal-50 border border-zinc-200">
                        <Camera className="h-4 w-4 text-teal-500" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-zinc-800">
                        {scan.summary || `Fridge scan · ${scan.detectedCount} item${scan.detectedCount === 1 ? "" : "s"}`}
                      </p>
                      <p className="text-xs text-zinc-500">
                        {format(new Date(scan.scannedAt), "MMM d, h:mm a")} · {scan.detectedCount} detected
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      <ScanDetailDrawer
        scanId={openScanId}
        open={openScanId !== null}
        onClose={() => setOpenScanId(null)}
      />
    </div>
  );
}
