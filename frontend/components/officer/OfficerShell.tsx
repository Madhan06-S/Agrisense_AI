"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronLeft,
  ChevronsLeft,
  ChevronsRight,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Users,
  X,
} from "lucide-react";
import { Brand, BrandMark } from "@/components/brand";
import NotificationBell from "@/components/NotificationBell";
import { Button } from "@/components/ds/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/dashboard/officer", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/officer/claims", label: "Claims", icon: ClipboardList },
  { href: "/dashboard/officer/farmers", label: "Farmers", icon: Users },
];

function isActive(pathname: string, href: string, exact?: boolean) {
  return exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

function SidebarContent({
  collapsed,
  pathname,
  onNavigate,
  onToggleCollapse,
}: {
  collapsed: boolean;
  pathname: string;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState("Officer");

  useEffect(() => {
    setName(localStorage.getItem("user_name") || "Officer");
  }, []);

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
    <div className="flex h-full min-h-0 flex-col bg-[#0b1610]">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-line",
          collapsed ? "justify-center px-2" : "justify-between gap-2 px-4"
        )}
      >
        {collapsed ? (
          <Link href="/dashboard/officer" aria-label="AgriSense AI officer dashboard">
            <BrandMark />
          </Link>
        ) : (
          <>
            <Brand href="/dashboard/officer" subtitle="Officer console" />
            {onToggleCollapse ? (
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Collapse sidebar"
                className="hidden h-8 w-8 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-text lg:grid"
              >
                <ChevronsLeft className="h-4 w-4" />
              </button>
            ) : null}
          </>
        )}
      </div>

      <nav aria-label="Officer navigation" className="flex-1 overflow-y-auto px-2 py-3">
        {NAV.map((item) => {
          const active = isActive(pathname, item.href, item.exact);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative mb-1 flex min-h-11 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors duration-200",
                collapsed ? "justify-center px-0" : "",
                active
                  ? "bg-primary-soft font-medium text-primary"
                  : "text-muted hover:bg-white/5 hover:text-cream"
              )}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 rounded-full bg-primary",
                    collapsed ? "left-1" : ""
                  )}
                />
              ) : null}
              <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
              {collapsed ? null : <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className={cn("shrink-0 border-t border-line p-3", collapsed ? "px-2" : "")}>
        <div className={cn("flex items-center gap-2.5", collapsed ? "justify-center" : "")}>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-[13px] font-bold text-primary">
            {name.slice(0, 1).toUpperCase()}
          </span>
          {collapsed ? null : (
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-text">{name}</p>
              <p className="truncate text-[11px] text-muted">Agriculture officer</p>
            </div>
          )}
          {collapsed ? null : (
            <button
              type="button"
              onClick={logout}
              aria-label="Sign out"
              title="Sign out"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-problem-soft hover:text-problem"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
        {collapsed ? (
          <button
            type="button"
            onClick={logout}
            aria-label="Sign out"
            title="Sign out"
            className="mt-2 grid h-9 w-full place-items-center rounded-lg text-muted transition-colors hover:bg-problem-soft hover:text-problem"
          >
            <LogOut className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function OfficerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem("agrisense-officer-collapsed") === "1");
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

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("agrisense-officer-collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    router.push(q ? `/dashboard/officer/claims?q=${encodeURIComponent(q)}` : "/dashboard/officer/claims");
  }

  return (
    <div className="min-h-screen bg-bg">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden border-r border-line transition-[width] duration-200 lg:block",
          collapsed ? "w-[76px]" : "w-[248px]"
        )}
      >
        <SidebarContent
          collapsed={collapsed}
          pathname={pathname}
          onToggleCollapse={toggleCollapsed}
        />
        {collapsed ? (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-label="Expand sidebar"
            className="absolute -right-3 top-[72px] grid h-6 w-6 place-items-center rounded-full border border-line bg-surface text-muted shadow-sm transition-colors hover:text-text"
          >
            <ChevronsRight className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            aria-label="Close navigation"
            className="absolute inset-0 bg-black/35"
            onClick={() => setMobileOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 w-[272px] border-r border-white/10 shadow-xl shadow-black/50">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
              className="absolute right-2 top-3 z-10 grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-surface-2"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent collapsed={false} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      {/* Main column */}
      <div className={cn("transition-[padding] duration-200", collapsed ? "lg:pl-[76px]" : "lg:pl-[248px]")}>
        <header className="sticky top-0 z-30 border-b border-white/10 bg-bg/95 backdrop-blur-md">
          {/* Faint field texture, kept to the header only so tables stay crisp. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden opacity-25"
            style={{
              backgroundImage: 'url(/assets/forest-bg.webp)',
              backgroundSize: 'cover',
              backgroundPosition: 'center 45%',
              filter: 'blur(6px) saturate(0.7)',
            }}
          />
          <div className="relative flex h-16 items-center gap-2 px-4 sm:gap-3 sm:px-6">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line text-muted transition-colors hover:text-text lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={submitSearch} role="search" className="relative min-w-0 flex-1 sm:max-w-md">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search claims, farmers, farms…"
                aria-label="Search claims, farmers and farms"
                className="ds-input has-icon h-11 min-h-11 text-[14px]"
              />
            </form>

            <div className="ml-auto flex items-center gap-2">
              <Link
                href="/dashboard/officer/farmers?new=1"
                className="hidden h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-medium text-on-gold transition-colors hover:bg-cream hover:text-bg sm:inline-flex"
              >
                <Users className="h-4 w-4" aria-hidden="true" />
                Register farmer
              </Link>
              <NotificationBell />
              <div className="ml-1 hidden items-center gap-2.5 border-l border-line pl-3 xl:flex">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-primary-soft text-[13px] font-bold text-primary">
                  O
                </span>
                <div className="leading-tight">
                  <p className="text-[13px] font-semibold text-text">Officer</p>
                  <p className="text-[11px] text-muted">Block agriculture</p>
                </div>
                <ChevronLeft className="h-3.5 w-3.5 rotate-180 text-muted" aria-hidden="true" />
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
