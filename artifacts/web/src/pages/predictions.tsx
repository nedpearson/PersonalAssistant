import { useQueryClient } from "@tanstack/react-query";
import {
  useListActivePredictions,
  useDismissPrediction,
  useRunOrchestratorSituation,
  getListActivePredictionsQueryKey,
} from "@workspace/api-client-react";
import { Sparkles, X, Compass } from "lucide-react";
import { useState } from "react";

const SEVERITY_COLOR: Record<string, string> = {
  info: "bg-zinc-100 text-zinc-700",
  warning: "bg-amber-100 text-amber-800",
  alert: "bg-rose-100 text-rose-800",
};

export default function PredictionsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useListActivePredictions(
    {},
    {
      query: {
        refetchInterval: 30_000,
        queryKey: getListActivePredictionsQueryKey(),
      },
    },
  );
  const dismiss = useDismissPrediction({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const runSituation = useRunOrchestratorSituation({
    mutation: { onSuccess: () => qc.invalidateQueries() },
  });
  const [situationReply, setSituationReply] = useState<string | null>(null);

  const items = data?.items ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <header className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900">Predictions</h1>
          <p className="text-sm text-zinc-500">
            Proactive suggestions based on your patterns. Nothing here runs without your say-so.
          </p>
        </div>
        <button
          onClick={() => {
            runSituation.mutate(
              { data: { trigger: "whats_my_situation" } },
              {
                onSuccess: (res) => setSituationReply(res.spokenReply ?? null),
              },
            );
          }}
          disabled={runSituation.isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Compass className="h-3.5 w-3.5" />
          What's my situation?
        </button>
      </header>

      {situationReply && (
        <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
          {situationReply}
        </div>
      )}

      <section className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
          <Sparkles className="h-4 w-4 text-zinc-400" />
          <h2 className="text-sm font-semibold text-zinc-800">Active predictions</h2>
          <span className="ml-auto text-[11px] text-zinc-400">{items.length}</span>
        </div>
        <ul className="divide-y divide-zinc-100">
          {isLoading && (
            <li className="px-4 py-6 text-center text-sm text-zinc-400">Loading…</li>
          )}
          {!isLoading && items.length === 0 && (
            <li className="px-4 py-10 text-center text-sm text-zinc-400">
              All quiet for now.
            </li>
          )}
          {items.map((p) => (
            <li key={p.id} className="flex items-start gap-3 px-4 py-3">
              <span className={`mt-0.5 rounded px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${SEVERITY_COLOR[p.severity] ?? "bg-zinc-100 text-zinc-600"}`}>
                {p.severity}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-900">{p.title}</p>
                {p.body && <p className="text-xs text-zinc-500">{p.body}</p>}
                <p className="mt-0.5 text-[11px] text-zinc-400">
                  {p.kind.replace(/_/g, " ")}
                  {p.expiresAt && ` · expires ${new Date(p.expiresAt).toLocaleString()}`}
                </p>
              </div>
              <button
                onClick={() => dismiss.mutate({ id: p.id })}
                disabled={dismiss.isPending}
                title="Dismiss"
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
