import { Link } from "wouter";
import { format, startOfDay, endOfDay, isToday } from "date-fns";
import {
  useListCalendarEvents,
  useListEmailThreads,
  useListOpenaiConversations,
  useHealthCheck,
  getHealthCheckQueryKey,
  useListTasks,
  getListTasksQueryKey,
} from "@workspace/api-client-react";
import type { CalendarEventItem, EmailThreadItem } from "@workspace/api-client-react";
import {
  LayoutDashboard,
  Calendar,
  Mail,
  CheckSquare2,
  ShoppingCart,
  UtensilsCrossed,
  Truck,
  Camera,
  Sparkles,
  FileText,
  Users,
  ChevronRight,
  Mic,
  Circle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { LoadingState } from "@/components/LoadingState";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { href: "/calendar", label: "Calendar", icon: Calendar, color: "text-blue-600", bg: "bg-blue-50", desc: "Events & schedule" },
  { href: "/email", label: "Gmail", icon: Mail, color: "text-red-500", bg: "bg-red-50", desc: "Inbox & messages" },
  { href: "/tasks", label: "Tasks", icon: CheckSquare2, color: "text-amber-500", bg: "bg-amber-50", desc: "To-dos & reminders" },
  { href: "/groceries", label: "Groceries", icon: ShoppingCart, color: "text-emerald-500", bg: "bg-emerald-50", desc: "Shopping list" },
  { href: "/meals", label: "Meals", icon: UtensilsCrossed, color: "text-orange-500", bg: "bg-orange-50", desc: "Meal planning" },
  { href: "/doordash", label: "DoorDash", icon: Truck, color: "text-red-600", bg: "bg-red-50", desc: "Food delivery" },
  { href: "/family", label: "Family", icon: Users, color: "text-purple-500", bg: "bg-purple-50", desc: "Shared schedules" },
  { href: "/notes", label: "Notes", icon: FileText, color: "text-zinc-500", bg: "bg-zinc-100", desc: "AI summaries" },
  { href: "/ai", label: "AI Inbox", icon: Sparkles, color: "text-indigo-600", bg: "bg-indigo-50", desc: "Chat & suggestions" },
  { href: "/fridge-scanner", label: "Fridge Scanner", icon: Camera, color: "text-teal-500", bg: "bg-teal-50", desc: "Scan & plan" },
];

function StatCard({
  label,
  value,
  href,
  icon: Icon,
  color,
  loading,
}: {
  label: string;
  value: string | number;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  loading?: boolean;
}) {
  return (
    <Link href={href}>
      <div className="flex items-center gap-3 rounded-xl border border-zinc-200 bg-white p-4 hover:border-zinc-300 hover:shadow-sm transition-all cursor-pointer">
        <div className={cn("flex h-9 w-9 items-center justify-center rounded-lg", color)}>
          <Icon className="h-4 w-4 text-white" />
        </div>
        <div>
          <p className="text-xs text-zinc-500">{label}</p>
          <p className="text-xl font-semibold text-zinc-900">
            {loading ? <span className="inline-block h-4 w-8 animate-pulse rounded bg-zinc-200" /> : value}
          </p>
        </div>
      </div>
    </Link>
  );
}

function EventRow({ event }: { event: CalendarEventItem }) {
  const start = new Date(event.startsAt);
  const time = event.allDay ? "All day" : format(start, "h:mm a");
  return (
    <div className="flex items-start gap-3 py-2.5 border-b border-zinc-50 last:border-0">
      <div
        className="mt-1 h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: event.calendarColor ?? "#6366f1" }}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-zinc-800">{event.title}</p>
        <p className="text-xs text-zinc-500">{time}</p>
      </div>
    </div>
  );
}

function EmailRow({ thread }: { thread: EmailThreadItem }) {
  const subject = thread.subject ?? "(no subject)";
  const initial = subject[0]?.toUpperCase() ?? "E";
  return (
    <Link href="/email">
      <div className="flex items-start gap-3 py-2.5 border-b border-zinc-50 last:border-0 hover:bg-zinc-50 rounded px-1 -mx-1 transition-colors cursor-pointer">
        <div className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-600">
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-zinc-800">{subject}</p>
          <p className="truncate text-xs text-zinc-500">{thread.snippet ?? ""}</p>
        </div>
      </div>
    </Link>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  const todayStart = startOfDay(new Date()).toISOString();
  const todayEnd = endOfDay(new Date()).toISOString();

  const { data: eventsData, isLoading: eventsLoading } = useListCalendarEvents({
    from: todayStart,
    to: todayEnd,
  });
  const { data: emailData, isLoading: emailLoading } = useListEmailThreads();
  const { data: convsData } = useListOpenaiConversations();
  const { data: tasksData, isLoading: tasksLoading } = useListTasks({}, {
    query: { queryKey: getListTasksQueryKey() },
  });
  const health = useHealthCheck({
    query: { refetchInterval: 10000, queryKey: getHealthCheckQueryKey() },
  });

  const todayEvents = eventsData?.events ?? [];
  const recentEmails = (emailData?.threads ?? []).slice(0, 5);
  const convCount = convsData?.length ?? 0;
  const apiOk = health.data?.status === "ok";

  return (
    <div className="overflow-auto">
      <div className="mx-auto max-w-5xl px-6 py-8">
        {/* Welcome */}
        <div className="mb-6 flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900">
              {greeting}{user?.displayName ? `, ${user.displayName.split(" ")[0]}` : ""}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">{format(new Date(), "EEEE, MMMM d, yyyy")}</p>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5">
            <span
              className={cn(
                "inline-block h-1.5 w-1.5 rounded-full",
                apiOk ? "bg-emerald-500" : "bg-zinc-300",
              )}
            />
            <span className="text-xs text-zinc-500">
              {apiOk ? "All systems normal" : "Checking status…"}
            </span>
          </div>
        </div>

        {/* Stats */}
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label="Today's Events"
            value={eventsLoading ? "–" : todayEvents.length}
            href="/calendar"
            icon={Calendar}
            color="bg-blue-500"
            loading={eventsLoading}
          />
          <StatCard
            label="Emails"
            value={emailLoading ? "–" : (emailData?.threads ?? []).length}
            href="/email"
            icon={Mail}
            color="bg-red-500"
            loading={emailLoading}
          />
          <StatCard
            label="Tasks"
            value={tasksLoading ? "–" : (tasksData?.tasks ?? []).length}
            href="/tasks"
            icon={CheckSquare2}
            color="bg-amber-500"
            loading={tasksLoading}
          />
          <StatCard
            label="AI Conversations"
            value={convCount}
            href="/ai"
            icon={Sparkles}
            color="bg-indigo-500"
          />
        </div>

        {/* Today + Emails */}
        <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Today's agenda */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Today's agenda</h2>
              <Link href="/calendar" className="text-xs text-indigo-600 hover:underline">
                View calendar →
              </Link>
            </div>
            <div className="px-5 py-2">
              {eventsLoading ? (
                <LoadingState label="Loading events…" className="py-8" />
              ) : todayEvents.length === 0 ? (
                <div className="py-8 text-center">
                  <Calendar className="mx-auto mb-2 h-8 w-8 text-zinc-200" />
                  <p className="text-sm text-zinc-400">No events today</p>
                  <Link href="/calendar" className="mt-1 block text-xs text-indigo-500 hover:underline">
                    Sync Google Calendar
                  </Link>
                </div>
              ) : (
                todayEvents.map((ev) => <EventRow key={ev.id} event={ev} />)
              )}
            </div>
          </div>

          {/* Recent emails */}
          <div className="rounded-xl border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
              <h2 className="text-sm font-semibold text-zinc-800">Recent emails</h2>
              <Link href="/email" className="text-xs text-indigo-600 hover:underline">
                Open inbox →
              </Link>
            </div>
            <div className="px-5 py-2">
              {emailLoading ? (
                <LoadingState label="Loading emails…" className="py-8" />
              ) : recentEmails.length === 0 ? (
                <div className="py-8 text-center">
                  <Mail className="mx-auto mb-2 h-8 w-8 text-zinc-200" />
                  <p className="text-sm text-zinc-400">No emails yet</p>
                  <Link href="/email" className="mt-1 block text-xs text-indigo-500 hover:underline">
                    Sync Gmail
                  </Link>
                </div>
              ) : (
                recentEmails.map((t) => <EmailRow key={t.id} thread={t} />)
              )}
            </div>
          </div>
        </div>

        {/* All sections */}
        <div>
          <h2 className="mb-3 text-sm font-semibold text-zinc-700">All sections</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {SECTIONS.map((sec) => {
              const Icon = sec.icon;
              return (
                <Link key={sec.href} href={sec.href}>
                  <div className="group flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-4 hover:border-zinc-300 hover:shadow-sm transition-all cursor-pointer">
                    <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg", sec.bg)}>
                      <Icon className={cn("h-4 w-4", sec.color)} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-zinc-800 group-hover:text-zinc-900">
                        {sec.label}
                      </p>
                      <p className="text-xs text-zinc-400">{sec.desc}</p>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
