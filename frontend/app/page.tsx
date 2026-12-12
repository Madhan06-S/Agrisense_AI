"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Camera, ChevronDown, CloudRain, Globe, Layers, Menu, Satellite, X } from "lucide-react";
import { LANGUAGES, useLanguage } from "@/components/i18n-provider";
import { Brand } from "@/components/brand";
import { TextLoop } from "@/components/core/text-loop";
import ScrollFrames from "@/components/ScrollFrames";

const LifelikeMeadow = dynamic(() => import("@/components/LifelikeMeadow"), {
  ssr: false,
  loading: () => null,
});

const READINGS = [
  {
    id: "satellite",
    name: "Satellite greenness",
    source: "Sentinel-2",
    summary:
      "Every 10-metre crop pixel inside your registered plot polygon is compared against the field's own seasonal baseline.",
    Icon: Satellite,
  },
  {
    id: "weather",
    name: "Weather & peril records",
    source: "IMD & Open-Meteo",
    summary:
      "District weather, storm, drought and temperature records confirm field stress across floods, cyclones, hail and dry spells.",
    Icon: CloudRain,
  },
  {
    id: "soil_radar",
    name: "Radar, heat & soil moisture",
    source: "Sentinel-1 SAR · MODIS · SMAP",
    summary:
      "Radar sees floodwater even through thick clouds, while thermal heat and satellite soil moisture confirm drought or standing-water stress.",
    Icon: Layers,
  },
  {
    id: "photo",
    name: "Geotagged field photo",
    source: "EXIF GPS & hash",
    summary:
      "One photo taken at your field is checked for boundary match, 48-hour freshness, and duplicate image reuse.",
    Icon: Camera,
  },
] as const;

export default function LandingPage() {
  const { t, lang, setLang } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeReading, setActiveReading] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-[#0d1710] font-sans text-[#f7f5ef] overflow-x-clip">
      {/* NAV — pinned across the full page top */}
      <header
        className={`fixed inset-x-0 top-0 z-50 w-full transition-colors duration-300 ${
          scrolled
            ? "border-b border-[#f7f5ef]/10 bg-[rgba(13,23,16,0.86)] backdrop-blur-md"
            : "bg-gradient-to-b from-[#08130d]/85 via-[#08130d]/40 to-transparent"
        }`}
      >
        <div className="grid h-16 w-full grid-cols-[1fr_auto] items-center gap-4 px-5 sm:px-8 md:grid-cols-[1fr_auto_1fr] lg:px-12">
          <Brand href="/" subtitle="Crop Cover" className="justify-self-start" />

          <nav
            aria-label="Primary"
            className="hidden items-center justify-center gap-8 text-sm font-medium text-[#f7f5ef]/85 md:flex"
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
            <div className="flex w-full flex-col gap-3 text-center">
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
            className="mx-auto mb-6 max-w-[820px] font-serif font-medium leading-[1.12] tracking-[-0.015em] text-[#ffffff]"
            style={{ fontSize: "clamp(2rem, 4.8vw, 3.85rem)" }}
          >
            Crop loss, verified from space.{" "}
            <TextLoop
              className="overflow-y-clip"
              transition={{
                type: "spring",
                stiffness: 900,
                damping: 80,
                mass: 10,
              }}
              variants={{
                initial: {
                  y: 20,
                  rotateX: 90,
                  opacity: 0,
                  filter: "blur(4px)",
                },
                animate: {
                  y: 0,
                  rotateX: 0,
                  opacity: 1,
                  filter: "blur(0px)",
                },
                exit: {
                  y: -20,
                  rotateX: -90,
                  opacity: 0,
                  filter: "blur(4px)",
                },
              }}
            >
              <span>Paid in 48 hours.</span>
              <span>Settled online fast.</span>
              <span>Direct to your bank.</span>
              <span>Zero paperwork.</span>
            </TextLoop>
          </h1>
          <p className="mx-auto mb-9 max-w-[560px] text-base leading-relaxed text-[#f7f5ef]/90 sm:text-lg">
            AgriSense AI verifies flood, drought, storm, pest or fire crop loss using satellite imagery, local weather records and one field photo. Claims are settled without paperwork or a field visit.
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

      {/* 3. HOW EVERY CLAIM IS VERIFIED (Asymmetric Editorial Showcase) */}
      <section
        id="what-we-check"
        className="relative bg-[#0d1710] py-24 md:py-32"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(60% 50% at 75% 42%, rgba(28, 52, 37, 0.36) 0%, rgba(13, 23, 16, 0) 72%)",
          }}
        />
        <div className="relative mx-auto max-w-6xl px-6">
          <div className="max-w-3xl">
            <h2
              className="font-serif font-medium leading-[1.1] tracking-[-0.02em] text-[#f5f2ea]"
              style={{ fontSize: "clamp(1.9rem, 3.8vw, 3.15rem)" }}
            >
              Four checks, one AI damage score
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
            {/* Left editorial column */}
            <div className="lg:col-span-5">
              <p className="max-w-[46ch] text-base leading-[1.7] text-[#d1d9d2] sm:text-[17px]">
                Whether crop loss comes from flood, drought, storm, hail, pests or fire, AgriSense
                AI weighs satellite greenness, radar and soil moisture, local weather records and
                your geotagged photo together into a 0 to 100 score. One cloudy pass never decides a
                claim.
              </p>

              {/* Anchored factual strip with clean tabular typography */}
              <dl className="mt-10 grid grid-cols-3 gap-6 border-t border-[#f5f2ea]/14 pt-7">
                <div>
                  <dt className="text-xs font-medium text-[#9fb0a4]">Typical payout</dt>
                  <dd className="mt-1.5 font-serif text-xl font-medium text-[#f5f2ea] sm:text-2xl">
                    48 hours
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-[#9fb0a4]">Verification</dt>
                  <dd className="mt-1.5 font-serif text-xl font-medium text-[#f5f2ea] sm:text-2xl">
                    Sentinel-2
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium text-[#9fb0a4]">Scheme</dt>
                  <dd className="mt-1.5 font-serif text-xl font-medium text-[#f5f2ea] sm:text-2xl">
                    PMFBY
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right interactive 4-reading inspection ledger (border-divided editorial rows, no stacked boxes) */}
            <div className="lg:col-span-7">
              <div className="divide-y divide-[#f5f2ea]/14 border-y border-[#f5f2ea]/14">
                {READINGS.map((item, idx) => {
                  const isOpen = activeReading === idx;
                  const Icon = item.Icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveReading(idx)}
                      aria-expanded={isOpen}
                      className={`group relative w-full py-5 pl-4 pr-3 text-left transition-colors sm:py-6 sm:pl-6 sm:pr-4 ${
                        isOpen ? "bg-[#132118]/75" : "hover:bg-[#132118]/40"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute inset-y-3 left-0 w-[2.5px] rounded-full transition-colors ${
                          isOpen ? "bg-[#d4b46a]" : "bg-transparent group-hover:bg-[#f5f2ea]/25"
                        }`}
                      />
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-4 min-w-0">
                          <span
                            className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-colors ${
                              isOpen
                                ? "border-[#d4b46a]/70 bg-[#d4b46a]/15 text-[#d4b46a]"
                                : "border-[#f5f2ea]/16 bg-[#132118] text-[#c2cbc4]"
                            }`}
                          >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="font-serif text-xl font-medium text-[#f5f2ea]">
                              {item.name}
                            </h3>
                            <p className="mt-0.5 font-mono text-[11.5px] text-[#9fb0a4]">
                              {item.source}
                            </p>
                          </div>
                        </div>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-[#d4b46a] transition-transform duration-200 ${
                            isOpen ? "rotate-180" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                      {isOpen && (
                        <p className="mt-3.5 pl-[56px] text-sm leading-relaxed text-[#d1d9d2]">
                          {item.summary}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Traffic light AI score verdict matrix (asymmetric split + hairline list instead of 3 generic cards) */}
        <div className="relative mx-auto mt-24 max-w-6xl px-6 md:mt-32">
          <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-16">
            <div className="lg:col-span-5">
              <h3
                className="font-serif font-medium leading-[1.12] tracking-[-0.02em] text-[#f5f2ea]"
                style={{ fontSize: "clamp(1.75rem, 3.3vw, 2.75rem)" }}
              >
                Green, Yellow or Red decision
              </h3>
              <p className="mt-4 max-w-[44ch] text-base leading-[1.7] text-[#d1d9d2]">
                After weighing satellite greenness, radar, soil moisture, local weather and photo
                checks, every claim maps onto one transparent threshold.
              </p>

              {/* Visual 0-100 threshold bar */}
              <div className="mt-8 rounded-xl border border-[#f5f2ea]/12 bg-[#121f17] p-4">
                <div className="flex items-center justify-between font-mono text-[11px] text-[#9fb0a4]">
                  <span>0 · Healthy</span>
                  <span>50 · Review</span>
                  <span>100 · Severe loss</span>
                </div>
                <div className="mt-2.5 flex h-2 w-full overflow-hidden rounded-full bg-[#0d1710]">
                  <div className="w-[35%] bg-[#86c79a]" />
                  <div className="w-[45%] bg-[#e5b869]" />
                  <div className="w-[20%] bg-[#ec9787]" />
                </div>
              </div>
            </div>

            <div className="lg:col-span-7">
              <div className="divide-y divide-[#f5f2ea]/14 border-y border-[#f5f2ea]/14">
                {[
                  {
                    label: "Green signal",
                    score: "Score ~15 / 100",
                    title: "Crop looks healthy",
                    dot: "bg-[#86c79a]",
                    accent: "text-[#86c79a]",
                    summary:
                      "Satellite greenness and local weather show normal crop growth. The claim closes automatically with no payout or inspection needed.",
                  },
                  {
                    label: "Yellow signal",
                    score: "Score 55–75 / 100",
                    title: "Officer field check",
                    dot: "bg-[#e5b869]",
                    accent: "text-[#e5b869]",
                    summary:
                      "Satellite and weather signals disagree, data was partial, or a photo check needs a closer look. An agriculture officer is sent with GPS to inspect the plot.",
                  },
                  {
                    label: "Red signal",
                    score: "Score ~88 / 100",
                    title: "Confirmed crop loss",
                    dot: "bg-[#ec9787]",
                    accent: "text-[#ec9787]",
                    summary:
                      "Satellite, weather and photo checks all confirm severe crop loss. Payout is auto-approved and sent to your bank within ~48 hours.",
                  },
                ].map((verdict) => (
                  <div key={verdict.label} className="py-6 first:pt-5 last:pb-5 sm:py-7">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-2 text-sm font-medium ${verdict.accent}`}>
                        <span className={`h-2 w-2 rounded-full ${verdict.dot}`} aria-hidden="true" />
                        {verdict.label}
                      </span>
                      <span className="rounded-md border border-[#f5f2ea]/12 bg-[#132118] px-2.5 py-0.5 font-mono text-xs tabular-nums text-[#c2cbc4]">
                        {verdict.score}
                      </span>
                    </div>
                    <h4 className="mt-3 font-serif text-2xl font-medium text-[#f5f2ea]">
                      {verdict.title}
                    </h4>
                    <p className="mt-2 max-w-[60ch] text-sm leading-[1.65] text-[#d1d9d2]">
                      {verdict.summary}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. FARMER & OFFICER PORTAL ARCHITECTURAL BAND (single split section instead of twin boxed cards) */}
      <section
        id="for-farmers-and-officers"
        className="border-t border-[#f5f2ea]/12 bg-[#101c15]"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-1 lg:grid-cols-12 lg:divide-x lg:divide-[#f5f2ea]/12">
          {/* Primary Farmer Portal (7 cols) */}
          <div className="flex flex-col justify-between px-6 py-16 sm:py-20 lg:col-span-7 lg:pr-12">
            <div>
              <span className="inline-block font-mono text-xs font-medium text-[#d4b46a]">
                Farmer portal
              </span>
              <h2 className="mt-3 font-serif text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-[#f5f2ea] sm:text-4xl">
                Your season, on one page.
              </h2>
              <ul className="mt-6 space-y-3 border-l border-[#d4b46a]/40 pl-4 text-sm leading-relaxed text-[#d1d9d2]">
                <li>Draw your plot boundary once from home or at the field.</li>
                <li>Follow crop greenness and local weather in English, Hindi, or Tamil.</li>
                <li>File crop damage with one photo for direct bank transfer payout.</li>
              </ul>
            </div>
            <div className="mt-9">
              <Link
                href="/login?role=farmer"
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#d4b46a] px-7 text-sm font-semibold text-[#0d1710] shadow-sm transition-colors hover:bg-[#f5f2ea] sm:w-auto"
              >
                Farmer sign in <span aria-hidden="true">→</span>
              </Link>
            </div>
          </div>

          {/* Secondary Officer Operations (5 cols) */}
          <div className="flex flex-col justify-between border-t border-[#f5f2ea]/12 px-6 py-16 sm:py-20 lg:col-span-5 lg:border-t-0 lg:pl-12">
            <div>
              <span className="inline-block font-mono text-xs font-medium text-[#9fb0a4]">
                Officer console
              </span>
              <h2 className="mt-3 font-serif text-3xl font-medium leading-[1.12] tracking-[-0.02em] text-[#f5f2ea] sm:text-4xl">
                Every check side by side.
              </h2>
              <ul className="mt-6 space-y-3 border-l border-[#f5f2ea]/20 pl-4 text-sm leading-relaxed text-[#d1d9d2]">
                <li>Review pending claims ranked by satellite, weather, and photo evidence.</li>
                <li>Verify EXIF GPS boundary match, photo freshness, and duplicate checks.</li>
                <li>Approve payouts or field visits with an immutable audit trail.</li>
              </ul>
            </div>
            <div className="mt-9">
              <Link
                href="/login?role=officer"
                className="inline-flex h-12 w-full items-center justify-center rounded-full border border-[#f5f2ea]/35 bg-[#0d1710]/60 px-7 text-sm font-medium text-[#f5f2ea] transition-colors hover:border-[#f5f2ea]/65 hover:bg-[#0d1710] sm:w-auto"
              >
                Officer sign in
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FOOTER */}
      <footer className="border-t border-[#f5f2ea]/12 bg-[#0d1710] py-12">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-6 text-center text-sm text-[#c2cbc4] md:flex-row md:text-left">
          <div>
            <Brand href="/" />
            <p className="mt-2.5 text-xs text-[#9fb0a4]">
              Parametric crop-insurance verification and direct benefit transfer payouts.
            </p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-6">
            <a href="#how-it-works" className="transition-colors hover:text-[#f5f2ea]">
              How it works
            </a>
            <a href="#what-we-check" className="transition-colors hover:text-[#f5f2ea]">
              What we check
            </a>
            <Link href="/privacy" className="transition-colors hover:text-[#f5f2ea]">
              Privacy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-[#f5f2ea]">
              Terms
            </Link>
            <Link href="/contact" className="transition-colors hover:text-[#f5f2ea]">
              Contact
            </Link>
          </nav>

          <p className="font-mono text-xs text-[#9fb0a4]">Pilot programme · PMFBY aligned</p>
        </div>
      </footer>
    </div>
  );
}
