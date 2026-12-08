"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronDown, Globe, Menu, X } from "lucide-react";
import { LANGUAGES, useLanguage } from "@/components/i18n-provider";
import ScrollFrames from "@/components/ScrollFrames";

const LifelikeMeadow = dynamic(() => import("@/components/LifelikeMeadow"), {
  ssr: false,
  loading: () => null,
});

export default function LandingPage() {
  const { t, lang, setLang } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#0d1710] font-sans text-[#f7f5ef] overflow-x-clip">
      {/* NAV */}
      <header
        className={`fixed inset-x-0 top-0 z-40 transition-colors duration-300 ${
          scrolled
            ? "border-b border-white/10 bg-[rgba(13,23,16,0.82)] backdrop-blur-md"
            : "bg-gradient-to-b from-[#0a160f]/75 to-transparent"
        }`}
      >
        <div className="mx-auto grid h-16 max-w-6xl grid-cols-[1fr_auto] items-center gap-4 px-6 md:grid-cols-[1fr_auto_1fr]">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 justify-self-start font-serif text-xl tracking-tight text-[#f7f5ef]"
          >
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#c9a961]/60"
              aria-hidden="true"
            >
              <span className="h-2 w-2 rounded-full bg-[#c9a961]" />
            </span>
            <span>
              AgriSense <span className="text-[#c9a961]">AI</span>
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center justify-center gap-7 text-sm font-medium text-[#f7f5ef]/85 md:flex"
          >
            <a href="#how-it-works" className="whitespace-nowrap transition-colors hover:text-white">
              {t("landing_nav_how")}
            </a>
            <a href="#what-we-check" className="whitespace-nowrap transition-colors hover:text-white">
              {t("landing_nav_tech")}
            </a>
            <a
              href="#for-farmers-and-officers"
              className="whitespace-nowrap transition-colors hover:text-white"
            >
              {t("landing_nav_officers")}
            </a>
            <a href="#faq" className="whitespace-nowrap transition-colors hover:text-white">
              {t("landing_nav_faq")}
            </a>
          </nav>

          <div className="flex items-center justify-end gap-3 justify-self-end">
            <div className="relative hidden sm:block">
              <Globe
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#f7f5ef]/70"
                aria-hidden="true"
              />
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as typeof lang)}
                className="h-9 cursor-pointer appearance-none rounded-full border border-white/20 bg-[#0d1710]/60 pl-8 pr-7 text-xs font-medium text-[#f7f5ef] backdrop-blur-sm transition-colors hover:border-white/35 focus:border-[#c9a961] focus:outline-none"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value} className="bg-[#16241c] text-[#f4efe4]">
                    {l.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#f7f5ef]/70"
                aria-hidden="true"
              />
            </div>

            <Link
              href="/login"
              className="hidden h-10 items-center justify-center rounded-full bg-[#c9a961] px-5 text-sm font-semibold text-[#0d1710] transition-colors hover:bg-[#f4efe4] md:inline-flex"
            >
              {t("landing_nav_signin")}
            </Link>

            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-full border border-white/20 text-[#f7f5ef] md:hidden"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-white/10 bg-[#0d1710]/95 px-6 py-5 backdrop-blur-md md:hidden">
            <div className="mx-auto flex max-w-6xl flex-col gap-3 text-center">
              <a
                href="#how-it-works"
                className="py-1.5 text-sm text-[#f7f5ef]/85"
                onClick={() => setMenuOpen(false)}
              >
                {t("landing_nav_how")}
              </a>
              <a
                href="#what-we-check"
                className="py-1.5 text-sm text-[#f7f5ef]/85"
                onClick={() => setMenuOpen(false)}
              >
                {t("landing_nav_tech")}
              </a>
              <a
                href="#for-farmers-and-officers"
                className="py-1.5 text-sm text-[#f7f5ef]/85"
                onClick={() => setMenuOpen(false)}
              >
                {t("landing_nav_officers")}
              </a>
              <a
                href="#faq"
                className="py-1.5 text-sm text-[#f7f5ef]/85"
                onClick={() => setMenuOpen(false)}
              >
                {t("landing_nav_faq")}
              </a>
              <div className="flex justify-center pt-1">
                <select
                  aria-label="Language"
                  value={lang}
                  onChange={(e) => setLang(e.target.value as typeof lang)}
                  className="h-9 rounded-full border border-white/20 bg-[#16241c] px-4 text-xs text-[#f7f5ef]"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.value} value={l.value}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
              <Link
                href="/login"
                onClick={() => setMenuOpen(false)}
                className="mt-2 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#c9a961] px-6 text-sm font-semibold text-[#0d1710]"
              >
                {t("landing_nav_signin")}
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* HERO */}
      <section className="relative flex min-h-[100svh] w-full items-center justify-center overflow-hidden pt-20 pb-20">
        <div className="absolute inset-0" aria-hidden="true">
          <LifelikeMeadow
            palette={{ sky: "day", grass: "spring", flowers: "blush" }}
            meadow={{ grass: 7, flowers: 6, trees: 6, butterflies: 5 }}
            look={{ focus: 4, glow: 5, rays: 5, grain: 2, vignette: 3 }}
            wind={4}
            pointer={{ brush: 6, spring: 5, swarm: true }}
            style={{ width: "100%", height: "100%", aspectRatio: "unset" }}
          />
        </div>
        {/* Light scrim keeps the meadow visible while keeping hero text readable */}
        <div
          className="pointer-events-none absolute inset-0 bg-[#08130d]/30"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(75% 65% at 50% 48%, rgba(8,19,13,0.55) 0%, rgba(8,19,13,0.28) 60%, rgba(13,23,16,0.78) 100%)",
          }}
          aria-hidden="true"
        />

        <div className="relative z-10 mx-auto w-full max-w-6xl px-6 text-center">
          <p className="mx-auto mb-5 max-w-[560px] text-sm font-medium text-[#f7f5ef]/85">
            Satellite-verified crop cover for small farms
          </p>
          <h1
            className="mx-auto mb-6 max-w-[800px] font-serif font-medium leading-[1.08] tracking-[-0.015em] text-[#ffffff]"
            style={{ fontSize: "clamp(2.35rem, 5vw, 4rem)" }}
          >
            Crop loss, verified from space. Paid in 48 hours.
          </h1>
          <p className="mx-auto mb-9 max-w-[560px] text-base leading-relaxed text-[#f7f5ef]/90 sm:text-lg">
            AgriSense AI checks your registered plot with satellite imagery, rainfall records and one field photo. Claims are settled without paperwork or a field visit.
          </p>

          <div className="mx-auto flex w-full max-w-md flex-col items-center justify-center gap-3 sm:max-w-none sm:flex-row">
            <Link
              href="/login?role=farmer"
              className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#c9a961] px-7 text-sm font-semibold text-[#0d1710] shadow-sm transition-colors hover:bg-[#f4efe4] sm:w-auto"
            >
              Farmer sign in <span aria-hidden="true">→</span>
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex h-12 w-full items-center justify-center rounded-full border border-[#f7f5ef]/40 bg-[#0d1710]/45 px-7 text-sm font-medium text-[#f7f5ef] backdrop-blur-sm transition-colors hover:border-[#f7f5ef]/70 hover:bg-[#0d1710]/70 sm:w-auto"
            >
              See how it works
            </a>
          </div>
          <p className="mt-6 text-xs text-[#f7f5ef]/60">
            Move your pointer or touch the meadow to part the grass and lift butterflies.
          </p>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0d1710] to-transparent" />
      </section>

      {/* 2. SCROLL ANIMATION */}
      <ScrollFrames />

      {/* 3. SHORT STORY / DESCRIPTION */}
      <section
        id="what-we-check"
        className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28"
      >
        <div className="mx-auto max-w-6xl px-6 text-center">
          <h2
            className="mx-auto max-w-[780px] font-serif font-medium leading-[1.12] text-[#f7f5ef]"
            style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}
          >
            Four readings, one decision.
          </h2>
          <p className="mx-auto mt-5 max-w-[58ch] text-base leading-relaxed text-[#f7f5ef]/85 sm:text-lg">
            Every claim is built from satellite greenness, rainfall records, an in-field sensor and
            a geotagged photo. One cloudy pass never decides a claim.
          </p>
        </div>
      </section>

      {/* 4. KEY HIGHLIGHTS */}
      <section className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-1 divide-y divide-white/15 md:grid-cols-3 md:divide-x md:divide-y-0">
            <div className="py-6 text-center md:px-8 md:py-2">
              <p className="font-serif text-3xl font-medium text-[#f7f5ef] sm:text-4xl">
                48 hours
              </p>
              <p className="mt-2 text-sm text-[#f7f5ef]/75">Typical payout</p>
            </div>
            <div className="py-6 text-center md:px-8 md:py-2">
              <p className="font-serif text-3xl font-medium text-[#f7f5ef] sm:text-4xl">
                Sentinel-2
              </p>
              <p className="mt-2 text-sm text-[#f7f5ef]/75">Satellite verification</p>
            </div>
            <div className="py-6 text-center md:px-8 md:py-2">
              <p className="font-serif text-3xl font-medium text-[#f7f5ef] sm:text-4xl">PMFBY</p>
              <p className="mt-2 text-sm text-[#f7f5ef]/75">Aligned scheme</p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. CALL TO ACTION */}
      <section
        id="for-farmers-and-officers"
        className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28"
      >
        <div className="mx-auto max-w-6xl px-6 text-center">
          <h2
            className="mx-auto max-w-[780px] font-serif font-medium leading-[1.12] text-[#f7f5ef]"
            style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}
          >
            Your season, on one page.
          </h2>
          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/login?role=farmer"
              className="inline-flex h-12 w-full items-center justify-center rounded-full bg-[#c9a961] px-7 text-sm font-semibold text-[#0d1710] transition-colors hover:bg-[#f4efe4] sm:w-auto"
            >
              Farmer sign in
            </Link>
            <Link
              href="/login?role=officer"
              className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/30 px-7 text-sm font-medium text-[#f7f5ef] transition-colors hover:border-white/60 hover:bg-white/5 sm:w-auto"
            >
              Officer sign in
            </Link>
          </div>
        </div>
      </section>

      {/* 6. FOOTER */}
      <footer className="border-t border-white/10 bg-[#0d1710] py-12">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-6 text-center text-sm text-[#f7f5ef]/70 md:flex-row md:text-left">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-2 font-serif text-lg tracking-tight text-[#f7f5ef]"
            >
              <span
                className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-[#c9a961]/60"
                aria-hidden="true"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#c9a961]" />
              </span>
              <span>
                AgriSense <span className="text-[#c9a961]">AI</span>
              </span>
            </Link>
            <p className="mt-2 text-xs text-[#f7f5ef]/65">
              Parametric crop-insurance verification and direct benefit transfer payouts.
            </p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-6">
            <a href="#how-it-works" className="transition-colors hover:text-[#f7f5ef]">
              How it works
            </a>
            <Link href="/privacy" className="transition-colors hover:text-[#f7f5ef]">
              Privacy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-[#f7f5ef]">
              Terms
            </Link>
            <Link href="/contact" className="transition-colors hover:text-[#f7f5ef]">
              Contact
            </Link>
          </nav>

          <p className="text-xs text-[#f7f5ef]/60">Pilot programme</p>
        </div>
      </footer>
    </div>
  );
}
