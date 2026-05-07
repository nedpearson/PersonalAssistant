import { Link, useRoute } from "wouter";
import { ArrowLeft, ExternalLink, ShoppingCart } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import {
  useGetDoorDashDraft,
  getGetDoorDashDraftQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { SkippedStaplesChips } from "@/components/SkippedStaplesChips";

export default function DoorDashDraftDetailPage() {
  const [, params] = useRoute("/doordash/drafts/:draftId");
  const draftId = params?.draftId ?? "";
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useGetDoorDashDraft(draftId, {
    query: {
      enabled: Boolean(draftId),
      queryKey: getGetDoorDashDraftQueryKey(draftId),
    },
  });

  async function refreshDraft() {
    if (!draftId) return;
    await queryClient.invalidateQueries({
      queryKey: getGetDoorDashDraftQueryKey(draftId),
    });
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-zinc-200 bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <Link
            href="/doordash/order-history"
            className="flex h-8 w-8 items-center justify-center rounded-md text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            aria-label="Back to all past orders"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50">
            <ShoppingCart className="h-5 w-5 text-red-500" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900">
              {data?.storeName ?? "DoorDash draft"}
            </h1>
            <p className="text-xs text-zinc-500">
              {data?.createdAt
                ? `Created ${(() => {
                    try {
                      return formatDistanceToNow(new Date(data.createdAt), {
                        addSuffix: true,
                      });
                    } catch {
                      return data.createdAt;
                    }
                  })()}`
                : "—"}
            </p>
          </div>
        </div>
        {data?.deepLinkUrl && (
          <a
            href={data.deepLinkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 rounded-lg bg-red-500 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-600"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open in DoorDash
          </a>
        )}
      </div>

      <div className="flex-1 overflow-auto px-6 py-6 space-y-4">
        {isLoading ? (
          <div className="rounded-xl border border-zinc-200 bg-white px-5 py-12 text-center text-sm text-zinc-400">
            Loading draft…
          </div>
        ) : error || !data ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-5 py-12 text-center text-sm text-red-700">
            Couldn't load this draft.
          </div>
        ) : (
          <>
            {data.skippedStaples.length > 0 && (
              <div className="rounded-xl border border-zinc-200 bg-white p-4">
                <SkippedStaplesChips
                  draftId={data.id}
                  skippedStaples={data.skippedStaples}
                  onChanged={refreshDraft}
                />
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 bg-white">
              <div className="border-b border-zinc-100 px-5 py-3">
                <h2 className="text-sm font-semibold text-zinc-800">
                  Items{" "}
                  <span className="font-normal text-zinc-400">
                    ({data.items.length})
                  </span>
                </h2>
              </div>
              {data.items.length === 0 ? (
                <div className="px-5 py-8 text-center text-sm text-zinc-400">
                  No items in this draft
                </div>
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {data.items.map((it) => (
                    <li
                      key={it.id}
                      className="flex items-center justify-between gap-3 px-5 py-3"
                    >
                      <p className="min-w-0 flex-1 truncate text-sm text-zinc-800">
                        {it.name}
                      </p>
                      <span className="shrink-0 text-xs text-zinc-500">
                        {it.quantity !== 1 || it.unit
                          ? `${it.quantity}${it.unit ? ` ${it.unit}` : ""}`
                          : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
