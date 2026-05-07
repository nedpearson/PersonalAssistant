import { Link, useLocation } from "wouter";
import { useState, useEffect } from "react";
import { useAuth } from "@/context/AuthContext";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  LayoutDashboard,
  Calendar,
  Mail,
  CheckSquare2,
  FileText,
  Users,
  ShoppingCart,
  UtensilsCrossed,
  Truck,
  Camera,
  Sparkles,
  Settings,
  Menu,
  Mic,
  Activity,
  Clock,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SyncStatusBadge } from "@/components/SyncStatusBadge";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
};

type NavGroup = {
  label: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    label: "",
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Productivity",
    items: [
      { href: "/calendar", label: "Calendar", icon: Calendar },
      { href: "/email", label: "Gmail", icon: Mail },
      { href: "/tasks", label: "Tasks", icon: CheckSquare2 },
      { href: "/notes", label: "Notes", icon: FileText },
      { href: "/family", label: "Family", icon: Users },
    ],
  },
  {
    label: "Food & Delivery",
    items: [
      { href: "/groceries", label: "Groceries", icon: ShoppingCart },
      { href: "/meals", label: "Meals", icon: UtensilsCrossed },
      { href: "/doordash", label: "DoorDash", icon: Truck },
      { href: "/fridge-scanner", label: "Fridge Scanner", icon: Camera },
    ],
  },
  {
    label: "AI",
    items: [
      { href: "/ai", label: "AI Inbox", icon: Sparkles },
      { href: "/timeline", label: "Timeline", icon: Clock },
      { href: "/predictions", label: "Predictions", icon: Zap },
    ],
  },
  {
    label: "System",
    items: [{ href: "/activity", label: "Activity", icon: Activity }],
  },
];

const SETTINGS_ITEM: NavItem = { href: "/settings", label: "Settings", icon: Settings };
const ALL_NAV_ITEMS: NavItem[] = [...NAV_GROUPS.flatMap((g) => g.items), SETTINGS_ITEM];

function NavLink({
  item,
  active,
  onClick,
}: {
  item: NavItem;
  active: boolean;
  onClick?: () => void;
}) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
        active
          ? "bg-indigo-50 font-medium text-indigo-700"
          : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900",
      )}
    >
      <Icon className={cn("h-4 w-4 shrink-0", active ? "text-indigo-600" : "text-zinc-400")} />
      {item.label}
    </Link>
  );
}

function SidebarContent({
  location,
  onNav,
  onCommandOpen,
}: {
  location: string;
  onNav?: () => void;
  onCommandOpen?: () => void;
}) {
  const { user, logout } = useAuth();
  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="px-5 pt-5 pb-3">
        <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">LifeFlow AI</p>
      </div>

      {onCommandOpen && (
        <div className="px-3 pb-2">
          <button
            onClick={onCommandOpen}
            className="flex w-full items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-400 hover:border-zinc-300 hover:text-zinc-600 transition-colors"
          >
            <span className="flex-1 text-left">Search or jump to…</span>
            <kbd className="hidden rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] text-zinc-400 sm:inline-block">
              ⌘K
            </kbd>
          </button>
        </div>
      )}

      <nav className="flex-1 space-y-3 overflow-y-auto px-3 pb-3">
        {NAV_GROUPS.map((group, gi) => (
          <div key={gi}>
            {group.label && (
              <p className="mb-0.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {group.label}
              </p>
            )}
            {group.items.map((item) => (
              <NavLink
                key={item.href}
                item={item}
                active={location === item.href}
                onClick={onNav}
              />
            ))}
          </div>
        ))}
      </nav>

      <div className="border-t border-zinc-100 px-3 py-2">
        <NavLink item={SETTINGS_ITEM} active={location === SETTINGS_ITEM.href} onClick={onNav} />
        <div className="mt-2 flex items-center gap-2 px-3 py-1">
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-zinc-700">
              {user?.displayName || user?.email}
            </p>
          </div>
          <button
            onClick={logout}
            className="shrink-0 text-xs text-zinc-400 hover:text-zinc-700 transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location, navigate] = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-zinc-50">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex">
        <SidebarContent
          location={location}
          onCommandOpen={() => setCommandOpen(true)}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="hidden items-center justify-end gap-2 border-b border-zinc-200 bg-white px-4 py-2 md:flex">
          <SyncStatusBadge />
        </header>
        <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 md:hidden">
          <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">LifeFlow AI</p>
          <SyncStatusBadge />
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100">
                <Menu className="h-5 w-5" />
              </button>
            </SheetTrigger>
            <SheetContent side="left" className="w-56 p-0">
              <SidebarContent
                location={location}
                onNav={() => setMobileOpen(false)}
                onCommandOpen={() => {
                  setMobileOpen(false);
                  setCommandOpen(true);
                }}
              />
            </SheetContent>
          </Sheet>
        </header>

        <main className="flex-1 overflow-auto">{children}</main>
      </div>

      <CommandDialog open={commandOpen} onOpenChange={setCommandOpen}>
        <CommandInput placeholder="Search sections…" />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Navigation">
            {ALL_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.href}
                  value={item.label}
                  onSelect={() => {
                    navigate(item.href);
                    setCommandOpen(false);
                  }}
                >
                  <Icon className="mr-2 h-4 w-4 text-zinc-400" />
                  {item.label}
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
