"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ChevronDown, Globe, Menu, X } from "lucide-react";
import { LANGUAGES, useLanguage } from "@/components/i18n-provider";

const LifelikeMeadow = dynamic(() => import("@/components/LifelikeMeadow"), {
  ssr: false,
  loading: () => null,
});

const FRAME_COUNT = 180;

interface StepItem {
  label: string;
  title: string;
  body: string;
  stillFrame: string;
}

const STEPS: StepItem[] = [
  {
    label: "Step 1 of 4",
    title: "Draw your plot boundary",
    body: "Mark the corners of your field on the map once and upload one field photo with GPS and timestamp. Every check after that stays tied to your plot.",
    stillFrame: "/frames/frame_001.jpg",
  },
  {
    label: "Step 2 of 4",
    title: "Satellite checks crop greenness",
    body: "Sentinel-2 measures vegetation greenness (NDVI) inside your boundary at 10-metre resolution and compares it with your plot's own season baseline.",
    stillFrame: "/frames/frame_045.jpg",
  },
  {
    label: "Step 3 of 4",
    title: "Rainfall and ground data confirm",
    body: "IMD and Open-Meteo rainfall records, soil moisture, and in-field sensor readings are weighed alongside the satellite reading. One cloudy pass never decides a claim.",
    stillFrame: "/frames/frame_090.jpg",
  },
  {
    label: "Step 4 of 4",
    title: "Payout sent within 48 hours",
    body: "When damage crosses the scheme trigger, payout is released by direct benefit transfer straight to your registered bank account, with no paperwork or follow-up visit.",
    stillFrame: "/frames/frame_135.jpg",
  },
];

const EVIDENCE_ITEMS = [
  {
    title: "Satellite greenness (NDVI)",
    detail: "Sentinel-2 imagery clipped to your exact field boundary and compared against its seasonal baseline.",
    icon: "M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16zm0 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10z",
  },
  {
    title: "District rainfall records",
    detail: "IMD and Open-Meteo 48-hour rainfall and dry-spell records confirm weather stress around your plot.",
    icon: "M8 3c-2 3-4 5-4 7a4 4 0 0 0 8 0c0-2-2-4-4-7zm8 6c-1.5 2-3 3.5-3 5a3 3 0 0 0 6 0c0-1.5-1.5-3-3-5z",
  },
  {
    title: "In-field sensor readings",
    detail: "Ground temperature and moisture readings from your area support what the satellite detects.",
    icon: "M10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm0-5a8 8 0 1 0 0 16 8 8 0 0 0 0-16z",
  },
  {
    title: "Geotagged field photo",
    detail: "One field photograph checked for EXIF GPS coordinates, 48-hour freshness, and duplicate hashes.",
    icon: "M4 6h3l1-2h4l1 2h3a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
  },
];

const FAQS = [
  {
    q: "What is parametric crop cover?",
    a: "Instead of waiting weeks for a manual crop-cutting survey, payouts are triggered when measured data such as satellite greenness (NDVI / VCI), flood index, or soil moisture crosses the loss threshold.",
  },
  {
    q: "What happens if clouds cover the satellite pass?",
    a: "Cloudy satellite passes are filtered out, and rainfall records plus ground sensor readings are checked together so one cloudy pass never decides a claim.",
  },
  {
    q: "How is my field photo verified?",
    a: "When you upload a photo of damaged crops, the system checks its EXIF GPS location against your registered boundary, verifies it was taken recently, and checks for duplicate images.",
  },
  {
    q: "How long does payout take?",
    a: "Once a claim is approved or crosses a parametric trigger, direct benefit transfer to your bank account is typically completed within 48 hours.",
  },
  {
    q: "Who can sign in?",
    a: "Farmers with a registered mobile number can track fields and file claims, and agriculture officers can review pending claims, evidence, and payouts.",
  },
];

function stepOpacity(progress: number, index: number, total: number): number {
  const slot = 1 / total;
  const start = index * slot;
  const end = (index + 1) * slot;
  const fade = 0.04;

  if (progress < start || progress > end) {
    // Allow first step visible at 0 and last step visible at 1
    if (index === 0 && progress <= start) return 1;
    if (index === total - 1 && progress >= end) return 1;
    return 0;
  }

  let inFactor = 1;
  if (index > 0 && progress < start + fade) {
    inFactor = (progress - start) / fade;
  }
  let outFactor = 1;
  if (index < total - 1 && progress > end - fade) {
    outFactor = (end - progress) / fade;
  }
  return Math.max(0, Math.min(1, Math.min(inFactor, outFactor)));
}

function StepStillRow({ step }: { step: StepItem }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.15 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  return (
    <div
      ref={rowRef}
      className={`overflow-hidden rounded-2xl border border-white/12 bg-[#132018] transition-all duration-500 ${
        visible ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0"
      }`}
    >
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0a140e]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={step.stillFrame}
          alt={step.title}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0d1710]/70 via-transparent to-transparent" />
      </div>
      <div className="p-6 text-center">
        <p className="text-xs font-medium text-[#c9a961]">{step.label}</p>
        <h3 className="mt-1.5 font-serif text-2xl font-medium text-[#f7f5ef]">{step.title}</h3>
        <p className="mx-auto mt-2.5 max-w-[46ch] text-sm leading-relaxed text-[#f7f5ef]/80">
          {step.body}
        </p>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const { t, lang, setLang } = useLanguage();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<HTMLImageElement[]>([]);
  const lastDrawnRef = useRef<number>(-1);
  const targetIndexRef = useRef<number>(0);
  const framesLoadingStartedRef = useRef<boolean>(false);

  const [progress, setProgress] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hasCanvasFrame, setHasCanvasFrame] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 36);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Lazy-load WebP frames once the scroll section approaches the viewport
  useEffect(() => {
    if (reducedMotion) return;
    const stage = stageRef.current;
    if (!stage) return;

    let cancelled = false;

    const drawFrameIndex = (idx: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Find nearest ready frame so scrolling never shows a blank hole
      let chosen: HTMLImageElement | undefined;
      for (let d = 0; d < FRAME_COUNT; d++) {
        const prev = framesRef.current[idx - d];
        if (prev && prev.complete && prev.naturalWidth > 0) {
          chosen = prev;
          break;
        }
        const next = framesRef.current[idx + d];
        if (next && next.complete && next.naturalWidth > 0) {
          chosen = next;
          break;
        }
      }
      if (!chosen) return;

      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (!cw || !ch) return;

      const ir = chosen.naturalWidth / chosen.naturalHeight;
      const cr = cw / ch;
      let w: number;
      let h: number;
      let x: number;
      let y: number;
      if (ir > cr) {
        h = ch;
        w = ch * ir;
        x = (cw - w) / 2;
        y = 0;
      } else {
        w = cw;
        h = cw / ir;
        x = 0;
        y = (ch - h) / 2;
      }

      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(chosen, x, y, w, h);
      setHasCanvasFrame(true);
    };

    const startPreload = () => {
      if (framesLoadingStartedRef.current) return;
      framesLoadingStartedRef.current = true;

      const imgs: HTMLImageElement[] = new Array(FRAME_COUNT);
      framesRef.current = imgs;

      const loadOne = (i: number) =>
        new Promise<void>((resolve) => {
          if (cancelled) {
            resolve();
            return;
          }
          const img = new Image();
          img.decoding = "async";
          img.src = `/frames/frame_${String(i + 1).padStart(3, "0")}.jpg`;
          img.onload = () => {
            imgs[i] = img;
            const target = targetIndexRef.current;
            if (i === 0 || Math.abs(i - target) <= 3 || lastDrawnRef.current !== target) {
              drawFrameIndex(target);
            }
            resolve();
          };
          img.onerror = () => resolve();
        });

      (async () => {
        await loadOne(0);
        // Load key step frames first, then fill the rest in small batches
        await Promise.all([19, 39, 57].map((k) => loadOne(k)));
        for (let i = 1; i < FRAME_COUNT; i += 10) {
          if (cancelled) break;
          const batch: Promise<void>[] = [];
          for (let j = i; j < Math.min(i + 10, FRAME_COUNT); j++) {
            if (j !== 19 && j !== 39 && j !== 57) batch.push(loadOne(j));
          }
          await Promise.all(batch);
        }
      })();
    };

    const obs = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          startPreload();
          obs.disconnect();
        }
      },
      { rootMargin: "600px 0px" }
    );
    obs.observe(stage);

    return () => {
      cancelled = true;
      obs.disconnect();
    };
  }, [reducedMotion]);

  // Scroll + resize loop for desktop sticky stage
  useEffect(() => {
    if (reducedMotion) return;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lastDrawnRef.current = -1;
    };

    const paintFromScroll = () => {
      rafId = 0;
      const rect = stage.getBoundingClientRect();
      const total = stage.offsetHeight - window.innerHeight;
      const passed = total > 0 ? Math.min(Math.max(-rect.top, 0), total) : 0;
      const p = total > 0 ? passed / total : 0;
      setProgress(p);

      const idx = Math.min(FRAME_COUNT - 1, Math.max(0, Math.round(p * (FRAME_COUNT - 1))));
      targetIndexRef.current = idx;
      if (idx === lastDrawnRef.current) return;

      let chosen: HTMLImageElement | undefined;
      for (let d = 0; d < FRAME_COUNT; d++) {
        const prev = framesRef.current[idx - d];
        if (prev && prev.complete && prev.naturalWidth > 0) {
          chosen = prev;
          break;
        }
        const next = framesRef.current[idx + d];
        if (next && next.complete && next.naturalWidth > 0) {
          chosen = next;
          break;
        }
      }
      if (!chosen) return;

      lastDrawnRef.current = idx;
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      if (!cw || !ch) return;

      const ir = chosen.naturalWidth / chosen.naturalHeight;
      const cr = cw / ch;
      let w: number;
      let h: number;
      let x: number;
      let y: number;
      if (ir > cr) {
        h = ch;
        w = ch * ir;
        x = (cw - w) / 2;
        y = 0;
      } else {
        w = cw;
        h = cw / ir;
        x = 0;
        y = (ch - h) / 2;
      }

      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(chosen, x, y, w, h);
      setHasCanvasFrame(true);
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(paintFromScroll);
      }
    };

    const onResize = () => {
      resizeCanvas();
      paintFromScroll();
    };

    resizeCanvas();
    paintFromScroll();

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, [reducedMotion]);

  const activeStepIndex = Math.min(
    STEPS.length - 1,
    Math.max(0, Math.floor(progress * STEPS.length))
  );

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

      {/* FACT STRIP */}
      <section className="border-y border-white/10 bg-[#0d1710] py-10">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid grid-cols-2 gap-8 text-center md:grid-cols-4">
            <div>
              <p className="font-serif text-2xl font-medium text-[#f7f5ef] sm:text-3xl">48 hours</p>
              <p className="mt-1 text-sm text-[#f7f5ef]/70">Payout reaches your bank account</p>
            </div>
            <div>
              <p className="font-serif text-2xl font-medium text-[#f7f5ef] sm:text-3xl">10 metres</p>
              <p className="mt-1 text-sm text-[#f7f5ef]/70">Satellite checks every field pixel</p>
            </div>
            <div>
              <p className="font-serif text-2xl font-medium text-[#f7f5ef] sm:text-3xl">IMD &amp; Open-Meteo</p>
              <p className="mt-1 text-sm text-[#f7f5ef]/70">Rainfall verified by district records</p>
            </div>
            <div>
              <p className="font-serif text-2xl font-medium text-[#f7f5ef] sm:text-3xl">PMFBY-aligned</p>
              <p className="mt-1 text-sm text-[#f7f5ef]/70">Works with existing crop cover</p>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS — SCROLL STORY (Desktop pinned stage; Mobile & Reduced Motion stacked list) */}
      <section id="how-it-works" className="bg-[#0d1710]">
        {!reducedMotion ? (
          <>
            {/* Desktop sticky scroll stage */}
            <div ref={stageRef} className="relative hidden h-[360vh] md:block">
              <div className="sticky top-0 h-screen w-full overflow-hidden bg-[#0d1710]">
                {/* Fallback still image so the stage is never an empty dark block */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/frames/frame_001.jpg"
                  alt=""
                  aria-hidden="true"
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
                    hasCanvasFrame ? "opacity-0" : "opacity-100"
                  }`}
                />
                <canvas
                  ref={canvasRef}
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-b from-[#0d1710]/70 via-[#0d1710]/55 to-[#0d1710]/90"
                />

                <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col items-center justify-center px-6 text-center">
                  <div className="relative flex min-h-[240px] w-full max-w-2xl items-center justify-center">
                    {STEPS.map((step, i) => {
                      const opacity = stepOpacity(progress, i, STEPS.length);
                      const isActive = opacity > 0.05;
                      return (
                        <div
                          key={step.title}
                          aria-hidden={!isActive}
                          className="absolute inset-0 flex flex-col items-center justify-center px-2 transition-opacity duration-150"
                          style={{
                            opacity,
                            pointerEvents: isActive ? "auto" : "none",
                          }}
                        >
                          <p className="mb-3 text-sm font-medium text-[#c9a961]">{step.label}</p>
                          <h2
                            className="mx-auto max-w-[800px] font-serif font-medium leading-[1.12] text-[#ffffff]"
                            style={{ fontSize: "clamp(2rem, 4vw, 3.25rem)" }}
                          >
                            {step.title}
                          </h2>
                          <p className="mx-auto mt-4 max-w-[560px] text-base leading-relaxed text-[#f7f5ef]/90 sm:text-lg">
                            {step.body}
                          </p>
                        </div>
                      );
                    })}
                  </div>

                  {/* Step progress bars */}
                  <div className="mt-8 flex items-center justify-center gap-2" aria-hidden="true">
                    {STEPS.map((step, i) => (
                      <span
                        key={step.title}
                        className={`h-1 rounded-full transition-all duration-300 ${
                          i === activeStepIndex ? "w-8 bg-[#c9a961]" : "w-3 bg-white/30"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Mobile stacked vertical list (no pinning / no scroll-jacking) */}
            <div className="mx-auto max-w-6xl px-6 py-16 md:hidden">
              <div className="mx-auto mb-10 max-w-3xl text-center">
                <p className="text-sm font-medium text-[#c9a961]">How it works</p>
                <h2 className="mt-2 font-serif text-3xl font-medium text-[#f7f5ef]">
                  From field photo to payout in four steps
                </h2>
                <p className="mt-3 text-base text-[#f7f5ef]/80">
                  Every claim follows the same four checks, with no manual paperwork.
                </p>
              </div>
              <div className="mx-auto grid max-w-2xl gap-6">
                {STEPS.map((step) => (
                  <StepStillRow key={step.title} step={step} />
                ))}
              </div>
            </div>
          </>
        ) : (
          /* Reduced motion: clean stacked list with still images on all viewports */
          <div className="mx-auto max-w-6xl px-6 py-20">
            <div className="mx-auto mb-12 max-w-3xl text-center">
              <p className="text-sm font-medium text-[#c9a961]">How it works</p>
              <h2 className="mt-2 font-serif text-3xl font-medium text-[#f7f5ef] sm:text-4xl">
                From field photo to payout in four steps
              </h2>
              <p className="mt-3 text-base text-[#f7f5ef]/80">
                Every claim follows the same four checks, with no manual paperwork.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {STEPS.map((step) => (
                <StepStillRow key={step.title} step={step} />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* WHAT WE CHECK + FOR FARMERS & OFFICERS */}
      <section
        id="what-we-check"
        className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28"
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium text-[#c9a961]">What every claim checks</p>
            <h2 className="mt-2 font-serif text-3xl font-medium text-[#f7f5ef] sm:text-5xl">
              Four measurements behind every decision
            </h2>
            <p className="mt-4 text-base leading-relaxed text-[#f7f5ef]/80 sm:text-lg">
              Each claim combines satellite greenness, weather records, ground sensors, and a
              geotagged field photo. Every check is recorded in an audit log.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-12">
            {/* Evidence list */}
            <div className="divide-y divide-white/10 border-y border-white/10 lg:col-span-7">
              {EVIDENCE_ITEMS.map((item) => (
                <div key={item.title} className="flex items-start gap-4 py-6">
                  <div className="mt-1 grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.04] text-[#c9a961]">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      aria-hidden="true"
                    >
                      <path d={item.icon} />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-serif text-xl font-medium text-[#f7f5ef]">{item.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-[#f7f5ef]/75">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Farmers & Officers */}
            <div id="for-farmers-and-officers" className="flex flex-col gap-6 lg:col-span-5">
              <div className="rounded-2xl border border-white/12 bg-[#132018] p-7">
                <h3 className="font-serif text-2xl font-medium text-[#f7f5ef]">For farmers</h3>
                <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#f7f5ef]/80">
                  <li>Register your boundary once from home or at the field.</li>
                  <li>Track crop greenness (NDVI) and 48-hour rainfall in English, Hindi, or Tamil.</li>
                  <li>Submit a claim with one photo and receive direct benefit transfer payouts.</li>
                </ul>
              </div>
              <div className="rounded-2xl border border-white/12 bg-[#132018] p-7">
                <h3 className="font-serif text-2xl font-medium text-[#f7f5ef]">For officers</h3>
                <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[#f7f5ef]/80">
                  <li>Review claims sorted by satellite, weather, and photo checks.</li>
                  <li>Inspect EXIF GPS match, freshness, and duplicate checks side by side.</li>
                  <li>Every approval, field visit, or payout is logged with a SHA-256 audit entry.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium text-[#c9a961]">Common questions</p>
            <h2 className="mt-2 font-serif text-3xl font-medium text-[#f7f5ef] sm:text-5xl">
              Frequently asked questions
            </h2>
            <p className="mt-4 text-base text-[#f7f5ef]/80">
              Straight answers on how plots are checked, verified, and paid.
            </p>
          </div>

          <div className="mx-auto mt-12 max-w-3xl divide-y divide-white/12 border-y border-white/12">
            {FAQS.map((f) => (
              <details key={f.q} className="group py-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-serif text-xl font-medium text-[#f7f5ef]">
                  <span>{f.q}</span>
                  <ChevronDown
                    className="h-5 w-5 shrink-0 text-[#c9a961] transition-transform duration-200 group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="mt-3 max-w-[65ch] text-sm leading-relaxed text-[#f7f5ef]/80 sm:text-base">
                  {f.a}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="border-t border-white/10 bg-[#0d1710] py-20 md:py-28">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-3xl rounded-3xl border border-white/12 bg-[#132018] px-6 py-12 text-center sm:px-12 sm:py-16">
            <h2 className="mx-auto max-w-[800px] font-serif text-3xl font-medium text-[#f7f5ef] sm:text-5xl">
              Check your field or review claims
            </h2>
            <p className="mx-auto mt-4 max-w-[560px] text-base text-[#f7f5ef]/80 sm:text-lg">
              Sign in with your registered mobile number to view your plot status, file a damage
              claim, or open the officer queue.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                href="/login?role=farmer"
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#c9a961] px-7 text-sm font-semibold text-[#0d1710] transition-colors hover:bg-[#f4efe4] sm:w-auto"
              >
                Farmer sign in <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/login?role=officer"
                className="inline-flex h-12 w-full items-center justify-center rounded-full border border-white/30 px-7 text-sm font-medium text-[#f7f5ef] transition-colors hover:border-white/60 hover:bg-white/5 sm:w-auto"
              >
                Officer sign in
              </Link>
            </div>
            <p className="mt-6 text-xs text-[#f7f5ef]/60">
              Aligned with PMFBY · Payouts by direct benefit transfer
            </p>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-white/10 bg-[#0d1710] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 text-center text-sm text-[#f7f5ef]/65 md:flex-row md:text-left">
          <div>
            <span className="font-serif font-medium text-[#f7f5ef]">AgriSense AI</span> · Satellite
            crop insurance verification and payouts.
          </div>
          <nav aria-label="Footer" className="flex flex-wrap justify-center gap-5">
            <a href="#how-it-works" className="hover:text-[#f7f5ef]">How it works</a>
            <a href="#what-we-check" className="hover:text-[#f7f5ef]">What we check</a>
            <a href="#faq" className="hover:text-[#f7f5ef]">FAQ</a>
            <Link href="/login" className="hover:text-[#f7f5ef]">Sign in</Link>
          </nav>
          <div>© 2026 AgriSense AI</div>
        </div>
      </footer>
    </div>
  );
}
