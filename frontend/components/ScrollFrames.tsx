"use client";

import { useEffect, useRef, useState } from "react";

// Original movie frames
const FRAME_COUNT = 40;
const BATCH_SIZE = 6;
const LERP_FACTOR = 0.12;
const AUTOPLAY_DURATION_MS = 5000;
const SCROLL_PAUSE_MS = 1800;

interface ScrollStep {
  number: string;
  title: string;
  description: string;
}

const STEPS: ScrollStep[] = [
  {
    number: "01",
    title: "Register your plot",
    description: "Draw your field boundary once and add one photo.",
  },
  {
    number: "02",
    title: "We watch the season",
    description: "Satellite passes track how green your plot is.",
  },
  {
    number: "03",
    title: "The loss is checked",
    description: "Rainfall records and a field sensor confirm it.",
  },
  {
    number: "04",
    title: "Paid in 48 hours",
    description: "The payout goes straight to your bank by direct benefit transfer.",
  },
];

function getFramePath(index: number): string {
  const num = String(index + 1).padStart(3, "0");
  return `/My_Movie_frames/frame_${num}.png`;
}

function getStepOpacity(progress: number, index: number, total: number): number {
  const slot = 1 / total;
  const start = index * slot;
  const end = (index + 1) * slot;
  const fade = 0.06;

  if (index === 0 && progress <= start) return 1;
  if (index === total - 1 && progress >= end) return 1;
  if (progress < start - fade || progress > end + fade) return 0;

  let fadeIn = 1;
  if (index > 0) {
    fadeIn = (progress - (start - fade)) / (fade * 2);
  }
  let fadeOut = 1;
  if (index < total - 1) {
    fadeOut = (end + fade - progress) / (fade * 2);
  }
  return Math.max(0, Math.min(1, Math.min(fadeIn, fadeOut)));
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
  alpha = 1
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const canvasRatio = canvasWidth / canvasHeight;

  let drawW = canvasWidth;
  let drawH = canvasHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawH = canvasHeight;
    drawW = canvasHeight * imgRatio;
    offsetX = (canvasWidth - drawW) / 2;
  } else {
    drawW = canvasWidth;
    drawH = canvasWidth / imgRatio;
    offsetY = (canvasHeight - drawH) / 2;
  }

  ctx.globalAlpha = alpha;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.globalAlpha = 1;
}

function findLoadedFrame(
  frames: (HTMLImageElement | undefined)[],
  index: number
): HTMLImageElement | null {
  const img = frames[index];
  if (img && img.complete && img.naturalWidth > 0) return img;
  for (let offset = 1; offset < FRAME_COUNT; offset++) {
    const back = index - offset;
    if (back >= 0) {
      const b = frames[back];
      if (b && b.complete && b.naturalWidth > 0) return b;
    }
    const fwd = index + offset;
    if (fwd < FRAME_COUNT) {
      const f = frames[fwd];
      if (f && f.complete && f.naturalWidth > 0) return f;
    }
  }
  return null;
}

export default function ScrollFrames() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<(HTMLImageElement | undefined)[]>(new Array(FRAME_COUNT));

  const targetProgressRef = useRef(0);
  const currentProgressRef = useRef(0);
  const lastUiProgressRef = useRef(-1);
  const lastDrawnKeyRef = useRef("");
  const needsRedrawRef = useRef(false);
  const rafIdRef = useRef(0);
  const lastTimeRef = useRef(0);
  const autoplayProgressRef = useRef(0);
  const lastScrollTimeRef = useRef(0);

  const [progress, setProgress] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [hasCanvasFrame, setHasCanvasFrame] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      needsRedrawRef.current = true;
    };

    const updateTargetFromScroll = () => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      const rect = wrapper.getBoundingClientRect();
      const scrollable = wrapper.offsetHeight - window.innerHeight;
      const raw = scrollable > 0 ? (-rect.top) / scrollable : 0;
      targetProgressRef.current = Math.max(0, Math.min(1, raw));
      lastScrollTimeRef.current = performance.now();
    };

    const drawLoop = (now: number) => {
      rafIdRef.current = 0;
      if (!lastTimeRef.current) lastTimeRef.current = now;
      const dt = Math.min(48, now - lastTimeRef.current);
      lastTimeRef.current = now;

      const recentlyScrolled = now - lastScrollTimeRef.current < SCROLL_PAUSE_MS;
      if (!recentlyScrolled) {
        autoplayProgressRef.current =
          (autoplayProgressRef.current + dt / AUTOPLAY_DURATION_MS) % 1;
        targetProgressRef.current = autoplayProgressRef.current;
      } else {
        autoplayProgressRef.current = targetProgressRef.current;
      }

      const target = targetProgressRef.current;
      const current = currentProgressRef.current;
      const diff = target - current;
      const next = Math.abs(diff) < 0.0003 ? target : current + diff * LERP_FACTOR;
      currentProgressRef.current = next;

      if (Math.abs(next - lastUiProgressRef.current) > 0.0015 || next === target) {
        lastUiProgressRef.current = next;
        setProgress(next);
      }

      const canvasEl = canvasRef.current;
      const context = canvasEl?.getContext("2d");
      if (canvasEl && context && canvasEl.clientWidth > 0 && canvasEl.clientHeight > 0) {
        const idxFloat = Math.min(FRAME_COUNT - 1, Math.max(0, next * (FRAME_COUNT - 1)));
        const i0 = Math.floor(idxFloat);
        const i1 = Math.min(FRAME_COUNT - 1, i0 + 1);
        const frac = idxFloat - i0;

        const snap = frac < 0.04 || frac > 0.96;
        const blendFrac = snap ? 0 : frac;
        const blendI1 = snap ? i0 : i1;

        const img0 = findLoadedFrame(framesRef.current, i0);
        const img1 =
          blendFrac > 0.001 && blendI1 !== i0
            ? findLoadedFrame(framesRef.current, blendI1)
            : null;

        const key = `${i0}-${blendI1}-${blendFrac.toFixed(3)}`;
        if (img0 && (key !== lastDrawnKeyRef.current || needsRedrawRef.current)) {
          context.clearRect(0, 0, canvasEl.clientWidth, canvasEl.clientHeight);
          drawCoverImage(context, img0, canvasEl.clientWidth, canvasEl.clientHeight, 1);
          if (img1 && img1 !== img0) {
            drawCoverImage(context, img1, canvasEl.clientWidth, canvasEl.clientHeight, blendFrac);
          }
          lastDrawnKeyRef.current = key;
          needsRedrawRef.current = false;
          setHasCanvasFrame(true);
        }
      }

      rafIdRef.current = window.requestAnimationFrame(drawLoop);
    };

    const scheduleFrame = () => {
      if (!rafIdRef.current) {
        lastTimeRef.current = 0;
        rafIdRef.current = window.requestAnimationFrame(drawLoop);
      }
    };

    const handleResize = () => {
      resizeCanvas();
      updateTargetFromScroll();
    };

    resizeCanvas();
    updateTargetFromScroll();

    window.addEventListener("scroll", updateTargetFromScroll, { passive: true });
    window.addEventListener("resize", handleResize);

    const handleFrameLoaded = () => {
      needsRedrawRef.current = true;
      scheduleFrame();
    };
    window.addEventListener("agrisense:frame-ready", handleFrameLoaded);

    rafIdRef.current = window.requestAnimationFrame(drawLoop);

    return () => {
      if (rafIdRef.current) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = 0;
      }
      window.removeEventListener("scroll", updateTargetFromScroll);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("agrisense:frame-ready", handleFrameLoaded);
    };
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) return;
    let cancelled = false;
    const loadedIndices = new Set<number>();

    const loadSingleFrame = (index: number) =>
      new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }
        const img = new Image();
        img.decoding = "async";
        img.src = getFramePath(index);

        img.onload = () => {
          if (cancelled) {
            resolve();
            return;
          }
          framesRef.current[index] = img;
          if (!loadedIndices.has(index)) {
            loadedIndices.add(index);
            setLoadedCount(loadedIndices.size);
          }
          window.dispatchEvent(new CustomEvent("agrisense:frame-ready"));
          resolve();
        };

        img.onerror = () => resolve();
      });

    const loadAllFrames = async () => {
      await loadSingleFrame(0);
      for (let start = 1; start < FRAME_COUNT; start += BATCH_SIZE) {
        if (cancelled) break;
        const batch: Promise<void>[] = [];
        for (let idx = start; idx < Math.min(start + BATCH_SIZE, FRAME_COUNT); idx++) {
          batch.push(loadSingleFrame(idx));
        }
        await Promise.all(batch);
      }
    };

    loadAllFrames();
    return () => {
      cancelled = true;
    };
  }, [reducedMotion]);

  const loadPercent = Math.min(100, Math.round((loadedCount / FRAME_COUNT) * 100));
  const showLoadingBar = loadPercent < 25;
  const activeStep = Math.min(STEPS.length - 1, Math.max(0, Math.floor(progress * STEPS.length)));

  if (reducedMotion) {
    return (
      <section id="how-it-works" className="bg-[#0d1710] py-20 md:py-28">
        <div className="mx-auto max-w-6xl px-6">
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#132018]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={getFramePath(0)}
              alt="Satellite crop verification overview"
              className="aspect-video w-full object-cover"
              loading="lazy"
            />
          </div>
          <ol className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step) => (
              <li key={step.number} className="border-t border-white/15 pt-4">
                <p className="text-xs font-medium text-[#c9a961]">{step.number}</p>
                <h2 className="mt-2 font-serif text-2xl font-medium text-[#f7f5ef]">
                  {step.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-[#f7f5ef]/80">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    );
  }

  return (
    <section id="how-it-works" ref={wrapperRef} className="relative h-[500vh] bg-[#0d1710]">
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#0d1710]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={getFramePath(0)}
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-300 ${
            hasCanvasFrame ? "opacity-0" : "opacity-100"
          }`}
        />

        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full"
          style={{ imageRendering: "auto" }}
        />

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d1710]/85 via-[#0d1710]/30 to-[#0d1710]/25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(65% 55% at 15% 88%, rgba(13,23,16,0.72) 0%, rgba(13,23,16,0) 75%)",
          }}
        />

        <div
          aria-live="polite"
          className={`pointer-events-none absolute inset-x-0 top-16 z-20 mx-auto max-w-6xl px-6 transition-opacity duration-500 ${
            showLoadingBar ? "opacity-100" : "opacity-0"
          }`}
        >
          <div className="flex items-center justify-between text-xs text-[#f7f5ef]/75">
            <span>Loading frames</span>
            <span>{loadPercent}%</span>
          </div>
          <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full bg-[#c9a961] transition-all duration-200"
              style={{ width: `${loadPercent}%` }}
            />
          </div>
        </div>

        <div className="relative z-10 mx-auto flex h-full max-w-6xl items-end px-6 pb-12 sm:pb-16">
          <div className="relative min-h-[150px] w-full max-w-xl pr-8 sm:min-h-[170px] sm:pr-0">
            {STEPS.map((step, index) => {
              const opacity = getStepOpacity(progress, index, STEPS.length);
              const isVisible = opacity > 0.05;
              const translateY = (1 - opacity) * 12;
              return (
                <div
                  key={step.number}
                  aria-hidden={!isVisible}
                  className="absolute inset-x-0 bottom-0 transition-[opacity,transform] duration-200 ease-out"
                  style={{
                    opacity,
                    transform: `translateY(${translateY}px)`,
                    pointerEvents: isVisible ? "auto" : "none",
                  }}
                >
                  <p className="text-sm font-medium text-[#c9a961]">{step.number}</p>
                  <h2
                    className="mt-2 font-serif font-medium leading-[1.12] text-[#f7f5ef]"
                    style={{ fontSize: "clamp(1.85rem, 4vw, 3.25rem)" }}
                  >
                    {step.title}
                  </h2>
                  <p className="mt-3 max-w-[44ch] text-base leading-relaxed text-[#f7f5ef]/85 sm:text-lg">
                    {step.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-4 top-1/2 z-20 flex -translate-y-1/2 flex-col items-end gap-2.5 sm:right-8"
        >
          {STEPS.map((step, index) => (
            <span
              key={step.number}
              className={`block h-[2px] rounded-full transition-all duration-300 ${
                index === activeStep ? "w-6 bg-[#c9a961]" : "w-3 bg-white/35"
              }`}
            />
          ))}
        </div>
      </div>
    </section>
  );
}