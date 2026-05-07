import { useState } from "react";
import { Camera, Upload, Package, Plus, Trash2, Pencil, Check, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useListFridgeScans,
  useListPantryItems,
  useCreatePantryItem,
  useUpdatePantryItem,
  useDeletePantryItem,
  getListPantryItemsQueryKey,
} from "@workspace/api-client-react";
import type { PantryItemDetail } from "@workspace/api-client-react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { format, parseISO } from "date-fns";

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

export default function FridgeScannerPage() {
  const [activeTab, setActiveTab] = useState<Location>("fridge");
  const [showAdd, setShowAdd] = useState(false);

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
                  <div key={scan.id} className="flex items-center gap-3 px-5 py-3.5 border-b border-zinc-50 last:border-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50">
                      <Camera className="h-4 w-4 text-teal-500" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-zinc-800">Fridge scan</p>
                      <p className="text-xs text-zinc-500">{scan.summary ?? "No summary"}</p>
                    </div>
                    <p className="text-xs text-zinc-400">{format(new Date(scan.scannedAt), "MMM d, h:mm a")}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
