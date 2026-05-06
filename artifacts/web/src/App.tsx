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
  const integrations = info.data?.integrations;

  return (
    <div className="min-h-screen w-full bg-zinc-50 text-zinc-900">
      <div className="mx-auto max-w-3xl px-6 py-16">
        <div className="mb-10">
          <p className="text-xs uppercase tracking-widest text-zinc-500">
            {info.data?.name ?? "LifeFlow AI"}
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
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-medium">Integrations</h2>
            <span className="text-xs text-zinc-500">
              {info.data?.environment ?? "—"}
            </span>
          </div>
          <ul className="grid grid-cols-2 gap-3 text-sm">
            {(
              [
                ["Database", integrations?.database],
                ["Google", integrations?.google],
                ["AI", integrations?.ai],
                ["DoorDash", integrations?.doordash],
              ] as const
            ).map(([label, configured]) => (
              <li
                key={label}
                className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2"
              >
                <span>{label}</span>
                <span className="flex items-center gap-2 text-xs text-zinc-500">
                  <StatusDot ok={!!configured} />
                  {configured ? "configured" : "not configured"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-zinc-500">
            Set credentials in <code>.env</code> (see <code>.env.example</code>) to
            enable each integration.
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
