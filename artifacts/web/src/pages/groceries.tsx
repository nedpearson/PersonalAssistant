import { useState, useMemo, useRef, useEffect } from "react";
import {
  useListGroceryLists,
  useCreateGroceryList,
  useDeleteGroceryList,
  useListGroceryCategories,
  useListGroceryItems,
  useCreateGroceryItem,
  useUpdateGroceryItem,
  useDeleteGroceryItem,
  useToggleGroceryItem,
  useClearPurchasedItems,
  useGetItemsForList,
  useCreateDoorDashHandoff,
  getListGroceryListsQueryKey,
  getListGroceryItemsQueryKey,
  getGetItemsForListQueryKey,
} from "@workspace/api-client-react";
import type {
  GroceryListItem,
  GroceryItemDetail,
  GroceryCategoryItem,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  ShoppingCart,
  Plus,
  Trash2,
  CheckCircle2,
  Circle,
  ChevronDown,
  ChevronRight,
  ShoppingBag,
  X,
  Loader2,
  RotateCcw,
  Star,
  Package,
  Truck,
  Tag,
  List,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { LoadingState } from "@/components/LoadingState";
import { ErrorState } from "@/components/ErrorState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// ─── Category helpers ─────────────────────────────────────────────────────────

const CATEGORY_EMOJIS: Record<string, string> = {
  Produce: "🥦",
  Dairy: "🥛",
  "Dairy & Eggs": "🥛",
  Meat: "🥩",
  "Meat & Seafood": "🥩",
  Frozen: "🧊",
  Pantry: "🫙",
  Drinks: "🧃",
  Beverages: "🧃",
  Snacks: "🍿",
  Household: "🏠",
  "School Lunch": "🎒",
  Kids: "🧸",
  Cleaning: "🧹",
  Toiletries: "🧴",
  Pet: "🐾",
  Other: "📦",
};

function categoryEmoji(name: string) {
  return CATEGORY_EMOJIS[name] ?? "📦";
}

// ─── Add Item Dialog ──────────────────────────────────────────────────────────

interface AddItemDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  listId: string;
  categories: GroceryCategoryItem[];
  onSuccess: () => void;
  editItem?: GroceryItemDetail | null;
}

function AddItemDialog({ open, onOpenChange, listId, categories, onSuccess, editItem }: AddItemDialogProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [notes, setNotes] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      if (editItem) {
        setName(editItem.name);
        setQuantity(editItem.quantity != null ? String(editItem.quantity) : "");
        setUnit(editItem.unit ?? "");
        setNotes(editItem.notes ?? "");
        setCategoryId(editItem.categoryId ?? "");
      } else {
        setName(""); setQuantity(""); setUnit(""); setNotes(""); setCategoryId("");
      }
      setTimeout(() => nameRef.current?.focus(), 50);
    }
  }, [open, editItem]);

  const createItem = useCreateGroceryItem({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(listId) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        onSuccess();
        onOpenChange(false);
      },
      onError() {
        toast({ title: "Failed to add item", variant: "destructive" });
      },
    },
  });

  const updateItem = useUpdateGroceryItem({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(listId) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        onSuccess();
        onOpenChange(false);
      },
      onError() {
        toast({ title: "Failed to update item", variant: "destructive" });
      },
    },
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const qty = quantity ? parseFloat(quantity) : undefined;
    const payload = {
      name: name.trim(),
      listId,
      quantity: qty && !isNaN(qty) ? qty : undefined,
      unit: unit.trim() || undefined,
      notes: notes.trim() || undefined,
      categoryId: categoryId || undefined,
    };
    if (editItem) {
      updateItem.mutate({ id: editItem.id, data: payload });
    } else {
      createItem.mutate({ data: payload });
    }
  }

  const busy = createItem.isPending || updateItem.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editItem ? "Edit Item" : "Add Item"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          <div className="space-y-1">
            <Label htmlFor="item-name">Name *</Label>
            <input
              id="item-name"
              ref={nameRef}
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="e.g. Whole milk"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="item-qty">Quantity</Label>
              <input
                id="item-qty"
                type="number"
                min="0.01"
                step="any"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="1"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="item-unit">Unit</Label>
              <input
                id="item-unit"
                className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="gal, oz, pkg…"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="item-cat">Category</Label>
            <select
              id="item-cat"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500 bg-white"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">— No category —</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="item-notes">Notes</Label>
            <input
              id="item-notes"
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="Optional note or brand preference"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <DialogFooter>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="rounded-lg border border-zinc-200 px-4 py-2 text-sm hover:bg-zinc-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !name.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {editItem ? "Save Changes" : "Add Item"}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Create List Dialog ───────────────────────────────────────────────────────

function CreateListDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setName(""); setTimeout(() => nameRef.current?.focus(), 50); }
  }, [open]);

  const createList = useCreateGroceryList({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListGroceryListsQueryKey() });
        onOpenChange(false);
      },
      onError() { toast({ title: "Failed to create list", variant: "destructive" }); },
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>New Shopping List</DialogTitle></DialogHeader>
        <form
          onSubmit={(e) => { e.preventDefault(); if (name.trim()) createList.mutate({ data: { name: name.trim() } }); }}
          className="space-y-4 py-1"
        >
          <div className="space-y-1">
            <Label htmlFor="list-name">List name</Label>
            <input
              id="list-name"
              ref={nameRef}
              required
              className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500"
              placeholder="e.g. Weekly groceries"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <DialogFooter>
            <button type="button" onClick={() => onOpenChange(false)} className="rounded-lg border border-zinc-200 px-4 py-2 text-sm hover:bg-zinc-50">Cancel</button>
            <button
              type="submit"
              disabled={createList.isPending || !name.trim()}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {createList.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create List
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Grocery Item Row ─────────────────────────────────────────────────────────

interface ItemRowProps {
  item: GroceryItemDetail;
  listId: string;
  onEdit: (item: GroceryItemDetail) => void;
  onDelete: (item: GroceryItemDetail) => void;
}

function ItemRow({ item, listId, onEdit, onDelete }: ItemRowProps) {
  const qc = useQueryClient();
  const { toast } = useToast();

  const toggle = useToggleGroceryItem({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(listId) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
      },
      onError() { toast({ title: "Failed to update item", variant: "destructive" }); },
    },
  });

  return (
    <div
      className={cn(
        "group flex items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-zinc-50",
        item.purchased && "opacity-60"
      )}
    >
      <button
        onClick={() => toggle.mutate({ id: item.id })}
        className="shrink-0 text-zinc-400 hover:text-emerald-600 transition-colors"
        aria-label={item.purchased ? "Mark unpurchased" : "Mark purchased"}
      >
        {toggle.isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : item.purchased ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        ) : (
          <Circle className="h-4 w-4" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <span className={cn("text-sm text-zinc-800", item.purchased && "line-through text-zinc-400")}>
          {item.quantity != null && (
            <span className="font-medium text-emerald-700 mr-1">
              {item.quantity}{item.unit ? ` ${item.unit}` : ""}
            </span>
          )}
          {item.name}
        </span>
        {item.notes && <p className="text-xs text-zinc-400 truncate mt-0.5">{item.notes}</p>}
      </div>

      {item.isFavorite && <Star className="h-3.5 w-3.5 shrink-0 text-amber-400 fill-amber-400" />}

      <div className="ml-auto hidden items-center gap-1 group-hover:flex">
        <button
          onClick={() => onEdit(item)}
          className="rounded p-1 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
        >
          <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="currentColor">
            <path d="M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Z" />
          </svg>
        </button>
        <button
          onClick={() => onDelete(item)}
          className="rounded p-1 text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

// ─── Items Panel ──────────────────────────────────────────────────────────────

interface ItemsPanelProps {
  list: GroceryListItem;
  categories: GroceryCategoryItem[];
  onAddItem: () => void;
  onEditItem: (item: GroceryItemDetail) => void;
  onDeleteItem: (item: GroceryItemDetail) => void;
}

function ItemsPanel({ list, categories, onAddItem, onEditItem, onDeleteItem }: ItemsPanelProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<"all" | "pending" | "purchased">("all");
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(["uncategorized", ...categories.map((c) => c.id)]));

  const { data, isLoading, isError, refetch } = useGetItemsForList(list.id);

  const clearPurchased = useClearPurchasedItems({
    mutation: {
      onSuccess(result) {
        qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(list.id) });
        toast({ title: `Cleared ${(result as unknown as { cleared?: number })?.cleared ?? ""} purchased items`.trim() });
      },
      onError() { toast({ title: "Failed to clear items", variant: "destructive" }); },
    },
  });

  const allItems: GroceryItemDetail[] = (data as unknown as { items?: GroceryItemDetail[] })?.items ?? [];

  const filtered = useMemo(() => {
    if (filter === "pending") return allItems.filter((i) => !i.purchased);
    if (filter === "purchased") return allItems.filter((i) => i.purchased);
    return allItems;
  }, [allItems, filter]);

  const grouped = useMemo(() => {
    const catMap = new Map<string, { label: string; emoji: string; items: GroceryItemDetail[] }>();
    for (const item of filtered) {
      const key = item.categoryId ?? "uncategorized";
      const cat = categories.find((c) => c.id === item.categoryId);
      if (!catMap.has(key)) {
        catMap.set(key, {
          label: cat?.name ?? "Other",
          emoji: cat ? categoryEmoji(cat.name) : "📦",
          items: [],
        });
      }
      catMap.get(key)!.items.push(item);
    }
    return [...catMap.entries()].map(([key, val]) => ({ key, ...val }));
  }, [filtered, categories]);

  const purchasedCount = allItems.filter((i) => i.purchased).length;
  const pendingCount = allItems.filter((i) => !i.purchased).length;

  if (isLoading) return <LoadingState label="Loading items…" />;
  if (isError) return <ErrorState message="Failed to load items" onRetry={() => refetch()} />;

  return (
    <div className="flex h-full flex-col">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-6 py-3">
        <div className="flex items-center gap-1 rounded-lg bg-zinc-100 p-0.5">
          {(["all", "pending", "purchased"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors",
                filter === f ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-500 hover:text-zinc-700"
              )}
            >
              {f} {f === "pending" ? `(${pendingCount})` : f === "purchased" ? `(${purchasedCount})` : `(${allItems.length})`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {purchasedCount > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  onClick={() => clearPurchased.mutate({ id: list.id })}
                  disabled={clearPurchased.isPending}
                  className="flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
                >
                  {clearPurchased.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
                  Clear {purchasedCount} purchased
                </button>
              </TooltipTrigger>
              <TooltipContent>Remove all checked-off items from this list</TooltipContent>
            </Tooltip>
          )}
          <button
            onClick={onAddItem}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Item
          </button>
        </div>
      </div>

      {/* Items */}
      <div className="flex-1 overflow-auto px-4 py-3">
        {filtered.length === 0 ? (
          <EmptyState
            icon={<ShoppingCart className="h-10 w-10 text-zinc-300" />}
            title={filter === "purchased" ? "Nothing purchased yet" : "List is empty"}
            description={filter === "all" ? "Add your first item to get started." : undefined}
            action={
              filter === "all" ? (
                <button
                  onClick={onAddItem}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  <Plus className="h-4 w-4" />
                  Add Item
                </button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-3">
            {grouped.map(({ key, label, emoji, items }) => {
              const isExpanded = expandedCats.has(key);
              return (
                <div key={key} className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
                  <button
                    onClick={() =>
                      setExpandedCats((prev) => {
                        const next = new Set(prev);
                        if (next.has(key)) next.delete(key); else next.add(key);
                        return next;
                      })
                    }
                    className="flex w-full items-center justify-between px-4 py-2.5 hover:bg-zinc-50 transition-colors"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-base">{emoji}</span>
                      <span className="text-sm font-medium text-zinc-800">{label}</span>
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-500">
                        {items.filter((i) => !i.purchased).length}/{items.length}
                      </span>
                    </div>
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-zinc-400" />
                    )}
                  </button>
                  {isExpanded && (
                    <div className="border-t border-zinc-100 px-2 py-1">
                      {items.map((item) => (
                        <ItemRow
                          key={item.id}
                          item={item}
                          listId={list.id}
                          onEdit={onEditItem}
                          onDelete={onDeleteItem}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function GroceriesPage() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [createListOpen, setCreateListOpen] = useState(false);
  const [editItem, setEditItem] = useState<GroceryItemDetail | null>(null);
  const [deleteItem, setDeleteItem] = useState<GroceryItemDetail | null>(null);
  const [deleteListId, setDeleteListId] = useState<string | null>(null);
  const [activeListId, setActiveListId] = useState<string | null>(null);

  const createDoorDashHandoff = useCreateDoorDashHandoff();

  const { data: listsData, isLoading: listsLoading, isError: listsError, refetch: refetchLists } = useListGroceryLists();
  const { data: catsData } = useListGroceryCategories();

  const lists: GroceryListItem[] = (listsData as unknown as { lists?: GroceryListItem[] })?.lists ?? [];
  const categories: GroceryCategoryItem[] = (catsData as unknown as { categories?: GroceryCategoryItem[] })?.categories ?? [];

  // Auto-select default list
  const activeList = useMemo(() => {
    if (activeListId) return lists.find((l) => l.id === activeListId) ?? null;
    return lists.find((l) => l.isDefault) ?? lists[0] ?? null;
  }, [lists, activeListId]);

  const deleteItemMutation = useDeleteGroceryItem({
    mutation: {
      onSuccess() {
        if (activeList) qc.invalidateQueries({ queryKey: getGetItemsForListQueryKey(activeList.id) });
        qc.invalidateQueries({ queryKey: getListGroceryItemsQueryKey() });
        setDeleteItem(null);
        toast({ title: "Item removed" });
      },
      onError() { toast({ title: "Failed to remove item", variant: "destructive" }); },
    },
  });

  const deleteListMutation = useDeleteGroceryList({
    mutation: {
      onSuccess() {
        qc.invalidateQueries({ queryKey: getListGroceryListsQueryKey() });
        setDeleteListId(null);
        setActiveListId(null);
        toast({ title: "List deleted" });
      },
      onError() { toast({ title: "Failed to delete list", variant: "destructive" }); },
    },
  });

  return (
    <div className="flex h-full">
      {/* ── Sidebar: lists ─────────────────────────────────────────────────── */}
      <aside className="flex w-64 shrink-0 flex-col border-r border-zinc-200 bg-white">
        <div className="flex items-center justify-between px-4 py-3 border-b border-zinc-100">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-emerald-600" />
            <span className="text-sm font-semibold text-zinc-800">Lists</span>
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                onClick={() => setCreateListOpen(true)}
                className="rounded p-1 text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 transition-colors"
              >
                <Plus className="h-4 w-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>New shopping list</TooltipContent>
          </Tooltip>
        </div>

        <div className="flex-1 overflow-auto py-2">
          {listsLoading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-zinc-400" />
            </div>
          )}
          {listsError && (
            <button onClick={() => refetchLists()} className="mx-3 mt-2 text-xs text-red-500 hover:underline">
              Retry loading lists
            </button>
          )}
          {lists.map((list) => (
            <div key={list.id} className="group relative">
              <button
                onClick={() => setActiveListId(list.id)}
                className={cn(
                  "flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors",
                  activeList?.id === list.id
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-zinc-700 hover:bg-zinc-50"
                )}
              >
                <ShoppingBag className="h-4 w-4 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{list.name}</p>
                  {list.isDefault && (
                    <p className="text-xs text-zinc-400">Default</p>
                  )}
                </div>
              </button>
              {!list.isDefault && (
                <button
                  onClick={(e) => { e.stopPropagation(); setDeleteListId(list.id); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 hidden rounded p-1 text-zinc-300 hover:text-red-500 group-hover:block"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          {!listsLoading && lists.length === 0 && (
            <div className="px-4 py-3 text-center text-xs text-zinc-400">
              <p>No lists yet.</p>
              <button onClick={() => setCreateListOpen(true)} className="mt-1 text-emerald-600 hover:underline">
                Create one
              </button>
            </div>
          )}
        </div>

        {/* Category legend */}
        <div className="border-t border-zinc-100 px-4 py-3">
          <p className="mb-2 text-xs font-medium text-zinc-400 uppercase tracking-wide">Categories</p>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            {categories.slice(0, 10).map((c) => (
              <div key={c.id} className="flex items-center gap-1 text-xs text-zinc-500">
                <span>{categoryEmoji(c.name)}</span>
                <span className="truncate">{c.name}</span>
              </div>
            ))}
          </div>
        </div>
      </aside>

      {/* ── Main: items ─────────────────────────────────────────────────────── */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50">
              <ShoppingCart className="h-5 w-5 text-emerald-500" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-zinc-900">
                {activeList?.name ?? "Groceries"}
              </h1>
              <p className="text-xs text-zinc-500">Shopping list synced with meals and DoorDash</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  disabled={createDoorDashHandoff.isPending}
                  onClick={async () => {
                    if (!activeList) return;
                    // Fetch current unpurchased items for this list
                    const listItems = (document.querySelectorAll('[data-grocery-item-id]') as NodeListOf<HTMLElement>);
                    // Pull unpurchased items from the query cache
                    const cachedData = qc.getQueryData(getGetItemsForListQueryKey(activeList.id)) as { items?: GroceryItemDetail[] } | undefined;
                    const unpurchased = (cachedData?.items ?? []).filter((i: GroceryItemDetail) => !i.purchased);
                    if (unpurchased.length === 0) {
                      toast({ title: "No items to order", description: "Add items to your list first.", variant: "destructive" });
                      return;
                    }
                    try {
                      const result = await createDoorDashHandoff.mutateAsync({
                        data: {
                          items: unpurchased.map((i: GroceryItemDetail) => ({
                            groceryItemId: i.id,
                            name: i.name,
                            quantity: i.quantity ?? 1,
                            unit: i.unit ?? undefined,
                          })),
                        },
                      });
                      window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
                      toast({
                        title: "Opening DoorDash",
                        description: `${unpurchased.length} item${unpurchased.length !== 1 ? "s" : ""} ready to add`,
                      });
                    } catch {
                      toast({ title: "Failed to create DoorDash order", variant: "destructive" });
                    }
                  }}
                  className="flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600 transition-colors disabled:opacity-50"
                >
                  {createDoorDashHandoff.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Truck className="h-3.5 w-3.5" />}
                  {createDoorDashHandoff.isPending ? "Building…" : "Send to DoorDash"}
                </button>
              </TooltipTrigger>
              <TooltipContent>Send unpurchased items to DoorDash</TooltipContent>
            </Tooltip>
          </div>
        </div>

        {/* Items panel */}
        {activeList ? (
          <ItemsPanel
            key={activeList.id}
            list={activeList}
            categories={categories}
            onAddItem={() => setAddItemOpen(true)}
            onEditItem={(item) => { setEditItem(item); setAddItemOpen(true); }}
            onDeleteItem={(item) => setDeleteItem(item)}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center">
            {listsLoading ? (
              <LoadingState label="Loading lists…" />
            ) : (
              <EmptyState
                icon={<ShoppingCart className="h-12 w-12 text-zinc-300" />}
                title="No shopping lists"
                description="Create your first grocery list to get started."
                action={
                  <button
                    onClick={() => setCreateListOpen(true)}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
                  >
                    <Plus className="h-4 w-4" />
                    New List
                  </button>
                }
              />
            )}
          </div>
        )}
      </div>

      {/* ── Dialogs ─────────────────────────────────────────────────────────── */}
      {activeList && (
        <AddItemDialog
          open={addItemOpen}
          onOpenChange={(v) => { setAddItemOpen(v); if (!v) setEditItem(null); }}
          listId={activeList.id}
          categories={categories}
          onSuccess={() => setEditItem(null)}
          editItem={editItem}
        />
      )}

      <CreateListDialog open={createListOpen} onOpenChange={setCreateListOpen} />

      <ConfirmDialog
        open={!!deleteItem}
        onOpenChange={(v) => !v && setDeleteItem(null)}
        title="Remove item?"
        description={`"${deleteItem?.name}" will be removed from your list.`}
        confirmLabel="Remove"
        destructive
        onConfirm={() => deleteItem && deleteItemMutation.mutate({ id: deleteItem.id })}
      />

      <ConfirmDialog
        open={!!deleteListId}
        onOpenChange={(v) => !v && setDeleteListId(null)}
        title="Delete list?"
        description="All items in this list will be permanently deleted."
        confirmLabel="Delete"
        destructive
        onConfirm={() => deleteListId && deleteListMutation.mutate({ id: deleteListId })}
      />
    </div>
  );
}
