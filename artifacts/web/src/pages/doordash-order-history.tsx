import { useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, Clock, Loader2, RefreshCw, Search, ShoppingBag } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import {
  useListDoorDashOrderHistory,
  getListDoorDashOrderHistoryQueryKey,
  useReorderLastDoorDash,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { SkippedStaplesChips } from "@/components/SkippedStaplesChips";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/hooks/use-toast";

const VERTICAL_LABEL: Record<string, string> = {
  restaurant: "Restaurant",
  grocery: "Grocery",
  convenience: "Convenience",
  retail: "Retail",
  pharmacy: "Pharmacy",
  household: "Household",
  unknown: "Other",
};

export default function DoorDashOrderHistoryPage() {
  const [merchantFilter, setMerchantFilter] = useState("");
  const [reorderingId, setReorderingId] = useState<string | null>(null);
  const [confirmOrder, setConfirmOrder] = useState<{
    draftId: string;
    merchant: string;
    totalLabel: string | null;
  } | null>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const reorderMutation = useReorderLastDoorDash();

  const { data, isLoading, error } = useListDoorDashOrderHistory(
    { limit: 200 },
    { query: { queryKey: getListDoorDashOrderHistoryQueryKey({ limit: 200 }) } },
  );

  const orders = data?.orders ?? [];

  const filtered = useMemo(() => {
    const q = merchantFilter.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((o) => (o.merchantName ?? "").toLowerCase().includes(q));
  }, [orders, merchantFilter]);

  const totalSpentCents = useMemo(
    () =>
      filtered.reduce(
        (sum, o) => (typeof o.totalCents === "number" ? sum + o.totalCents : sum),
        0,
      ),
    [filtered],
  );
  const countedOrders = useMemo(
    () => filtered.filter((o) => typeof o.totalCents === "number").length,
    [filtered],
  );

  const monthlyBreakdown = useMemo(() => {
    const buckets = new Map<string, { label: string; cents: number; sortKey: string }>();
    for (const o of filtered) {
      if (typeof o.totalCents !== "number") continue;
      const d = new Date(o.placedAt);
      if (Number.isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleString("en-US", { month: "short", year: "numeric" });
      const existing = buckets.get(sortKey);
      if (existing) {
        existing.cents += o.totalCents;
      } else {
        buckets.set(sortKey, { label, cents: o.totalCents, sortKey });
      }
    }
    return Array.from(buckets.values()).sort((a, b) =>
      a.sortKey < b.sortKey ? 1 : a.sortKey > b.sortKey ? -1 : 0,
    );
  }, [filtered]);

  async function refreshOrders() {
    await queryClient.invalidateQueries({
      queryKey: getListDoorDashOrderHistoryQueryKey({ limit: 200 }),
    });
  }

  async function handleReorder(sourceDraftId: string) {
    if (reorderingId) return;
    setReorderingId(sourceDraftId);
    try {
      const result = await reorderMutation.mutateAsync({
        data: { draftId: sourceDraftId },
      });
      toast({ title: "New draft created — opening DoorDash…" });
      await refreshOrders();
      if (result?.deepLinkUrl) {
        window.open(result.deepLinkUrl, "_blank", "noopener,noreferrer");
      }
    } catch {
      toast({ title: "Couldn't reorder this order", variant: "destructive" });
    } finally {
      setReorderingId(null);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <Link
            href="/doordash"
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            aria-label="Back to DoorDash"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
            <Clock className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">All past orders</h1>
            <p className="text-xs text-zinc-500">
              {orders.length} order{orders.length !== 1 ? "s" : ""} on file
            </p>
          </div>
        </div>
        {countedOrders > 0 && (
          <div className="text-right" data-testid="order-history-total-spent">
            <p className="text-[11px] uppercase tracking-wide text-zinc-500">
              Total spent
            </p>
            <p className="text-lg font-semibold text-zinc-900">
              ${(totalSpentCents / 100).toFixed(2)}
            </p>
            <p className="text-[11px] text-zinc-400">
              across {countedOrders} order{countedOrders !== 1 ? "s" : ""}
            </p>
          </div>
        )}
      </div>

      {monthlyBreakdown.length > 0 && (
        <div
          className="border-b border-zinc-200 bg-zinc-50 px-6 py-3"
          data-testid="order-history-monthly-breakdown"
        >
          <p className="mb-2 text-[11px] uppercase tracking-wide text-zinc-500">
            By month
          </p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1.5">
            {monthlyBreakdown.map((m) => (
              <li
                key={m.sortKey}
                className="flex items-center gap-1.5 text-xs text-zinc-700"
                data-testid={`order-history-month-${m.sortKey}`}
              >
                <span className="text-zinc-500">{m.label}</span>
                <span className="font-semibold text-zinc-900">
                  ${(m.cents / 100).toFixed(2)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex-1 overflow-auto px-6 py-6">
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2">
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            type="text"
            value={merchantFilter}
            onChange={(e) => setMerchantFilter(e.target.value)}
            placeholder="Filter by merchant…"
            className="flex-1 bg-transparent text-sm text-zinc-800 placeholder:text-zinc-400 focus:outline-none"
            data-testid="order-history-merchant-filter"
          />
          {merchantFilter && (
            <button
              type="button"
              onClick={() => setMerchantFilter("")}
              className="text-xs text-zinc-500 hover:text-zinc-800"
            >
              Clear
            </button>
          )}
        </div>

        {isLoading ? (
          <div className="rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center text-sm text-zinc-400">
            Loading orders…
          </div>
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-12 text-center text-sm text-red-700">
            Couldn't load order history.
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center">
            <ShoppingBag className="mx-auto mb-2 h-6 w-6 text-zinc-300" />
            <p className="text-sm text-zinc-500">
              {orders.length === 0
                ? "No past orders yet"
                : "No orders match that merchant"}
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((o) => {
              const merchant = o.merchantName ?? "DoorDash";
              const verticalLabel =
                o.vertical && VERTICAL_LABEL[o.vertical]
                  ? VERTICAL_LABEL[o.vertical]
                  : o.vertical ?? null;
              const totalLabel =
                typeof o.totalCents === "number"
                  ? `$${(o.totalCents / 100).toFixed(2)}`
                  : null;
              const placedAtLabel = (() => {
                try {
                  return formatDistanceToNow(new Date(o.placedAt), {
                    addSuffix: true,
                  });
                } catch {
                  return o.placedAt;
                }
              })();
              const isReordering = reorderingId === o.draftId;
              return (
                <li key={o.id} data-testid={`order-history-row-${o.id}`}>
                  <div className="rounded-xl border border-zinc-200 bg-white px-5 py-3 hover:border-zinc-300">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-900">
                          {merchant}
                        </p>
                        <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
                          {verticalLabel && (
                            <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-zinc-600">
                              {verticalLabel}
                            </span>
                          )}
                          <span>{placedAtLabel}</span>
                          {o.orderStatus && o.orderStatus !== "handed_off" && (
                            <span className="text-zinc-400">· {o.orderStatus}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        {totalLabel && (
                          <span
                            className="text-sm font-semibold text-zinc-900"
                            data-testid={`order-history-total-${o.id}`}
                          >
                            {totalLabel}
                          </span>
                        )}
                        {o.draftId && (
                          <>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmOrder({
                                draftId: o.draftId!,
                                merchant,
                                totalLabel,
                              })
                            }
                            disabled={isReordering || reorderingId !== null}
                            className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                            data-testid={`order-history-reorder-${o.id}`}
                          >
                            {isReordering ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RefreshCw className="h-3 w-3" />
                            )}
                            {isReordering ? "Reordering…" : "Reorder"}
                          </button>
                          <Link
                            href={`/doordash/drafts/${o.draftId}`}
                            className="text-xs font-medium text-red-500"
                            data-testid={`order-history-view-draft-${o.id}`}
                          >
                            View draft →
                          </Link>
                          </>
                        )}
                      </div>
                    </div>
                    {o.draftId && o.skippedStaples.length > 0 && (
                      <SkippedStaplesChips
                        draftId={o.draftId}
                        skippedStaples={o.skippedStaples}
                        onChanged={refreshOrders}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <ConfirmDialog
        open={confirmOrder !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmOrder(null);
        }}
        title={
          confirmOrder
            ? `Send the same order to ${confirmOrder.merchant} again?`
            : "Reorder?"
        }
        description={
          confirmOrder
            ? `We'll create a new draft with the same items${
                confirmOrder.totalLabel ? ` (${confirmOrder.totalLabel} last time)` : ""
              } and open DoorDash.`
            : undefined
        }
        confirmLabel="Reorder"
        cancelLabel="Cancel"
        onConfirm={() => {
          const order = confirmOrder;
          setConfirmOrder(null);
          if (order) void handleReorder(order.draftId);
        }}
      />
    </div>
  );
}
