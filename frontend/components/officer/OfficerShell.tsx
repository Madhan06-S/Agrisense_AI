"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Brand } from "@/components/brand";
import NotificationBell from "@/components/NotificationBell";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard/officer", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/officer/claims", label: "Claims", icon: ClipboardList },
  { href: "/dashboard/officer/farmers", label: "Farmers", icon: Users },
];

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

export function OfficerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [name, setName] = useState("Officer");
  const [query, setQuery] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    try {
      setName(localStorage.getItem("user_name") || "Officer");
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setMobileOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/dashboard/officer/claims?q=${encodeURIComponent(q)}` : "/dashboard/officer/claims");
  }

  function logout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    document.cookie = "access_token=; path=/; max-age=0";
    document.cookie = "user_role=; path=/; max-age=0";
    router.push("/");
  }

  return (
    <div className="officer-theme min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation"
                className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-text lg:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <Brand href="/dashboard/officer" tone="light" subtitle="Claims Operations" />
            </div>

            <nav aria-label="Officer navigation" className="hidden h-16 items-stretch gap-1 lg:flex">
              {NAV.map((item) => {
                const active = isActive(pathname, item.href, item.exact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex items-center border-b-2 px-3.5 text-[13.5px] transition-colors",
                      active
                        ? "border-primary font-semibold text-text"
                        : "border-transparent font-medium text-muted hover:text-text"
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <form onSubmit={submitSearch} role="search" className="relative hidden w-56 sm:block xl:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search claims or farmers..."
                aria-label="Search claims or farmers"
                className="h-9 w-full rounded-lg border border-line bg-surface-2/60 pl-8.5 pr-3 text-[13px] text-text placeholder:text-muted/80 transition-colors focus:border-primary focus:bg-surface focus:outline-none"
              />
            </form>

            <Link
              href="/dashboard/officer/farmers?new=1"
              className="hidden h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-on-primary transition-colors hover:bg-primary-strong md:inline-flex"
            >
              <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
              New farmer
            </Link>

            <NotificationBell />

            <div className="hidden items-center gap-2 border-l border-line pl-2.5 sm:flex">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-primary-soft text-[12px] font-semibold text-primary">
                {name.slice(0, 1).toUpperCase()}
              </span>
              <span className="max-w-[96px] truncate text-[13px] font-medium text-text">{name}</span>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="grid h-8 w-8 place-items-center rounded-md text-muted transition-colors hover:bg-problem-soft hover:text-problem"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/35"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-[272px] flex-col border-r border-line bg-surface p-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-line pb-4">
              <Brand href="/dashboard/officer" tone="light" subtitle="Claims Operations" />
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
                className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={submitSearch} role="search" className="relative mt-4">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search claims or farmers..."
                aria-label="Search claims or farmers"
                className="h-9 w-full rounded-lg border border-line bg-surface-2/60 pl-8.5 pr-3 text-[13px] text-text placeholder:text-muted/80 focus:border-primary focus:bg-surface focus:outline-none"
              />
            </form>

            <nav aria-label="Officer mobile navigation" className="mt-4 flex-1 space-y-1">
              {NAV.map((item) => {
                const active = isActive(pathname, item.href, item.exact);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] transition-colors",
                      active
                        ? "bg-primary-soft font-semibold text-primary"
                        : "text-muted hover:bg-surface-2 hover:text-text"
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center justify-between border-t border-line pt-3">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-text">{name}</p>
                <p className="text-[11px] text-muted">Claims Officer</p>
              </div>
              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-medium text-problem hover:bg-problem-soft"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
