import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login";
import RegisterPage from "@/pages/register";
import AccountPage from "@/pages/account";
import CalendarPage from "@/pages/calendar";
import EmailPage from "@/pages/email";
import AiChatPage from "@/pages/ai-chat";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ProtectedShell } from "@/components/ProtectedShell";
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
    <div className="mx-auto max-w-3xl px-6 py-16">
      <div className="mb-10">
        <h1 className="text-3xl font-semibold tracking-tight">Platform status</h1>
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
                {info.isLoading ? "Checking…" : apiOk ? "Reachable" : "Unreachable"}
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
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const [location] = [typeof window !== "undefined" ? window.location.pathname : "/"];

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span className="text-sm text-zinc-400">Loading…</span>
      </div>
    );
  }
  if (!user) return <Redirect to="/login" />;
  return <ProtectedShell>{children}</ProtectedShell>;
}

function Router() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <span className="text-sm text-zinc-400">Loading…</span>
      </div>
    );
  }

  return (
    <Switch>
      <Route path="/login">
        {user ? <Redirect to="/" /> : <LoginPage />}
      </Route>
      <Route path="/register">
        {user ? <Redirect to="/" /> : <RegisterPage />}
      </Route>
      <Route path="/">
        <AuthGate><Home /></AuthGate>
      </Route>
      <Route path="/account">
        <AuthGate><AccountPage /></AuthGate>
      </Route>
      <Route path="/calendar">
        <AuthGate><CalendarPage /></AuthGate>
      </Route>
      <Route path="/email">
        <AuthGate><EmailPage /></AuthGate>
      </Route>
      <Route path="/ai">
        <AuthGate><AiChatPage /></AuthGate>
      </Route>
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthProvider>
          <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Router />
          </WouterRouter>
        </AuthProvider>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
