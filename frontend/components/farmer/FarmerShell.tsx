"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, House, MessageSquareText, Sprout, User, Globe } from "lucide-react";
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
        className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        aria-hidden="true"
      />
      <select
        aria-label="Language"
        value={lang}
        onChange={(e) => setLang(e.target.value as typeof lang)}
        className="h-10 cursor-pointer appearance-none rounded-full border border-white/15 bg-black/20 pl-8 pr-7 text-[13px] font-medium text-cream transition-colors hover:border-white/25 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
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
    <div className="relative min-h-screen text-cream">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(8,20,15,0.55)] backdrop-blur-2xl">
        <div className="mx-auto grid h-[72px] w-full max-w-[1120px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6">
          <Brand href="/dashboard/farmer" className="justify-self-start" />

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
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
                    "rounded-full px-3.5 py-2 text-[14px] transition-colors duration-200",
                    active
                      ? "font-medium text-primary"
                      : "text-muted hover:bg-white/5 hover:text-cream"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center justify-end gap-2 justify-self-end">
            {action}
            <LanguageSelect />
            <NotificationBell />
            <Link
              href="/dashboard/farmer/profile"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-3.5 text-[13px] font-medium text-on-gold transition-colors hover:bg-cream hover:text-bg"
            >
              <User className="h-[15px] w-[15px]" strokeWidth={1.9} aria-hidden="true" />
              <span className="hidden sm:inline">Profile</span>
              <span className="sr-only sm:hidden">Your profile</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-[1120px] px-4 pb-32 pt-6 sm:px-6 md:pb-16 md:pt-10">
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
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[rgba(8,19,14,0.66)] pb-[env(safe-area-inset-bottom)] backdrop-blur-2xl md:hidden"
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
                active ? "font-medium text-primary" : "text-muted"
              )}
            >
              <span
                className={cn(
                  "grid h-7 w-12 place-items-center rounded-full transition-colors",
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
