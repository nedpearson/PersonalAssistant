import { Link, useLocation } from "wouter";
import { useAuth } from "@/context/AuthContext";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/calendar", label: "Calendar" },
  { href: "/email", label: "Gmail" },
  { href: "/ai", label: "AI Chat" },
  { href: "/account", label: "Account" },
];

export function ProtectedShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const [location] = useLocation();

  return (
    <div className="flex min-h-screen bg-zinc-50">
      {/* Sidebar */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-200 bg-white md:flex">
        <div className="p-5">
          <p className="text-[10px] uppercase tracking-widest text-zinc-400">LifeFlow AI</p>
        </div>
        <nav className="flex-1 px-3">
          {NAV.map(({ href, label }) => (
            <Link
              key={href}
              href={href}
              className={`mb-0.5 flex items-center rounded-lg px-3 py-2 text-sm transition ${
                location === href
                  ? "bg-zinc-100 font-medium text-zinc-900"
                  : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
              }`}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="border-t border-zinc-100 p-4">
          <p className="truncate text-xs text-zinc-500">{user?.displayName || user?.email}</p>
          <button
            onClick={logout}
            className="mt-2 text-xs text-zinc-400 hover:text-zinc-700"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-3 md:hidden">
          <p className="text-xs font-medium uppercase tracking-widest text-zinc-500">
            LifeFlow AI
          </p>
          <div className="flex items-center gap-3">
            {NAV.map(({ href, label }) => (
              <Link key={href} href={href} className="text-sm text-zinc-600 hover:text-zinc-900">
                {label}
              </Link>
            ))}
            <button onClick={logout} className="text-sm text-zinc-400 hover:text-zinc-700">
              Sign out
            </button>
          </div>
        </header>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
