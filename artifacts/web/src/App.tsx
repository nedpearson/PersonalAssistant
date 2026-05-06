import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import {
  useHealthCheck,
  useGetSystemInfo,
  getHealthCheckQueryKey,
  getGetSystemInfoQueryKey,
} from "@workspace/api-client-react";

const queryClient = new QueryClient();

function StatusDot({ ok }: { ok: boolean }) {
  return (
    <span
      className={`inline-block h-2 w-2 rounded-full ${
        ok ? "bg-emerald-500" : "bg-zinc-400"
      }`}
      aria-hidden
    />
  );
}

function Home() {
  const health = useHealthCheck({
    query: { refetchInterval: 5000, queryKey: getHealthCheckQueryKey() },
  });
  const info = useGetSystemInfo({
    query: { queryKey: getGetSystemInfoQueryKey() },
  });

  const ok = health.data?.status === "ok";
  const apiOk = info.data?.status === "ok";

  return (
    <div className="min-h-screen w-full bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <div className="mb-10">
          <p className="text-xs uppercase tracking-widest text-zinc-500">
            LifeFlow AI
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Platform status
          </h1>
          <p className="mt-2 text-sm text-zinc-600">
            Synced web and mobile clients backed by a shared API.
          </p>
        </div>

        <section className="rounded-xl border border-zinc-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <StatusDot ok={ok} />
              <div>
                <div className="text-sm font-medium">API server</div>
                <div className="text-xs text-zinc-500">
                  {health.isLoading
                    ? "Checking…"
                    : ok
                      ? `Healthy · uptime ${Math.round(health.data?.uptimeSeconds ?? 0)}s`
                      : "Unreachable"}
                </div>
              </div>
            </div>
            <code className="rounded bg-zinc-100 px-2 py-1 text-xs text-zinc-600">
              GET /api/healthz
            </code>
          </div>
        </section>

        <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <StatusDot ok={apiOk} />
              <div>
                <div className="text-sm font-medium">System info</div>
                <div className="text-xs text-zinc-500">
                  {info.isLoading
                    ? "Checking…"
                    : apiOk
                      ? "Reachable"
                      : "Unreachable"}
                </div>
              </div>
            </div>
            <code className="rounded bg-zinc-100 px-2 py-1 text-xs text-zinc-600">
              GET /api/system/info
            </code>
          </div>
          <p className="mt-4 text-xs text-zinc-500">
            Integration credentials are configured via <code>.env</code> (see{" "}
            <code>.env.example</code>).
          </p>
        </section>
      </div>
    </div>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
