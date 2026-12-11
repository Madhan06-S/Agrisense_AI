"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, Globe, House, MessageSquareText, Sprout, User } from "lucide-react";
import { Brand } from "@/components/brand";
import NotificationBell from "@/components/NotificationBell";
import { LANGUAGES, useLanguage } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";

const NAV = [
  { key: "home", href: "/dashboard/farmer", label: "Home", icon: House },
  { key: "farms", href: "/dashboard/farmer/farms", label: "Farms", icon: Sprout },
  { key: "claims", href: "/dashboard/farmer/claims", label: "Claims", icon: ClipboardList },
  { key: "copilot", href: "/dashboard/farmer/copilot", label: "Copilot", icon: MessageSquareText },
] as const;

function LanguageSelect() {
  const { lang, setLang } = useLanguage();
  const current = LANGUAGES.find((l) => l.value === lang) ?? LANGUAGES[0];

  return (
    <div className="relative">
      <Globe
        className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => setLang(e.target.value as typeof lang)}
        className="h-9 cursor-pointer appearance-none rounded-lg border border-line bg-surface pl-8 pr-7 text-[13px] font-medium text-text transition-colors hover:border-line-strong focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
      >
        {LANGUAGES.map((l) => (
          <option key={l.value} value={l.value} className="bg-surface text-text">
            {l.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 12 8"
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 h-2 w-2 -translate-y-1/2 text-muted"
      >
        <path d="M1 1.5 6 6.5l5-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <span className="sr-only">{current.label}</span>
    </div>
  );
}

export function FarmerShell({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen bg-bg text-text">
      <header className="sticky top-0 z-40 border-b border-line bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-[1280px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Brand href="/dashboard/farmer" tone="light" subtitle="Farmer Portal" />

            <nav aria-label="Primary" className="hidden h-16 items-stretch gap-1 md:flex">
              {NAV.map((item) => {
                const active =
                  item.href === "/dashboard/farmer"
                    ? pathname === item.href
                    : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.key}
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
            {action}
            <LanguageSelect />
            <NotificationBell />
            <Link
              href="/dashboard/farmer/profile"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-[13px] font-medium text-on-primary shadow-xs transition-colors hover:bg-primary-strong"
            >
              <User className="h-3.5 w-3.5" strokeWidth={1.9} aria-hidden="true" />
              <span className="hidden sm:inline">Profile</span>
              <span className="sr-only sm:hidden">Your profile</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}

/** Fixed bottom navigation for the farmer portal on small screens. */
export function FarmerTabBar() {
  const pathname = usePathname();
  const { t } = useLanguage();
  const labels: Record<string, string> = {
    home: t("nav_home"),
    farms: t("nav_farms"),
    claims: t("nav_claims"),
    copilot: t("nav_copilot"),
  };

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-4">
        {NAV.map((item) => {
          const active =
            item.href === "/dashboard/farmer"
              ? pathname === item.href
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.key}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[62px] flex-col items-center justify-center gap-1 px-1 pb-1 pt-2 text-[11px] transition-colors",
                active ? "font-semibold text-primary" : "text-muted"
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-12 place-items-center rounded-lg transition-colors",
                  active ? "bg-primary-soft" : "bg-transparent"
                )}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
              </span>
              {labels[item.key]}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
