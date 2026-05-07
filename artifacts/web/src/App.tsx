import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import LoginPage from "@/pages/login";
import RegisterPage from "@/pages/register";
import DashboardPage from "@/pages/dashboard";
import CalendarPage from "@/pages/calendar";
import EmailPage from "@/pages/email";
import AiChatPage from "@/pages/ai-chat";
import TasksPage from "@/pages/tasks";
import GroceriesPage from "@/pages/groceries";
import DoorDashPage from "@/pages/doordash";
import DoorDashOrderHistoryPage from "@/pages/doordash-order-history";
import DoorDashDraftDetailPage from "@/pages/doordash-draft-detail";
import MealsPage from "@/pages/meals";
import FridgeScannerPage from "@/pages/fridge-scanner";
import FamilyPage from "@/pages/family";
import NotesPage from "@/pages/notes";
import SettingsPage from "@/pages/settings";
import MemoryPage from "@/pages/memory";
import ActivityPage from "@/pages/activity";
import TimelinePage from "@/pages/timeline";
import PredictionsPage from "@/pages/predictions";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { AppLayout } from "@/components/AppLayout";

const queryClient = new QueryClient();

function Spinner() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-700" />
    </div>
  );
}

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Redirect to="/login" />;
  return <AppLayout>{children}</AppLayout>;
}

function Router() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;

  return (
    <Switch>
      <Route path="/login">{user ? <Redirect to="/" /> : <LoginPage />}</Route>
      <Route path="/register">{user ? <Redirect to="/" /> : <RegisterPage />}</Route>
      <Route path="/">
        <AuthGate><DashboardPage /></AuthGate>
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
      <Route path="/tasks">
        <AuthGate><TasksPage /></AuthGate>
      </Route>
      <Route path="/groceries">
        <AuthGate><GroceriesPage /></AuthGate>
      </Route>
      <Route path="/doordash">
        <AuthGate><DoorDashPage /></AuthGate>
      </Route>
      <Route path="/doordash/order-history">
        <AuthGate><DoorDashOrderHistoryPage /></AuthGate>
      </Route>
      <Route path="/doordash/drafts/:draftId">
        <AuthGate><DoorDashDraftDetailPage /></AuthGate>
      </Route>
      <Route path="/meals">
        <AuthGate><MealsPage /></AuthGate>
      </Route>
      <Route path="/fridge-scanner">
        <AuthGate><FridgeScannerPage /></AuthGate>
      </Route>
      <Route path="/family">
        <AuthGate><FamilyPage /></AuthGate>
      </Route>
      <Route path="/notes">
        <AuthGate><NotesPage /></AuthGate>
      </Route>
      <Route path="/settings">
        <AuthGate><SettingsPage /></AuthGate>
      </Route>
      <Route path="/settings/memory">
        <AuthGate><MemoryPage /></AuthGate>
      </Route>
      <Route path="/activity">
        <AuthGate><ActivityPage /></AuthGate>
      </Route>
      <Route path="/timeline">
        <AuthGate><TimelinePage /></AuthGate>
      </Route>
      <Route path="/predictions">
        <AuthGate><PredictionsPage /></AuthGate>
      </Route>
      <Route path="/account">
        <Redirect to="/settings" />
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
