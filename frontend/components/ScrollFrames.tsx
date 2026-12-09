"use client";

import { useEffect, useRef, useState } from "react";

interface VideoStep {
  title: string;
  description: string;
  src: string;
}

const STEPS: VideoStep[] = [
  {
    title: "Register your plot",
    description: "Draw your field boundary once and add one photo.",
    src: "/videos/vid1.config.mp4",
  },
  {
    title: "We watch the season",
    description: "Satellite passes track how green your plot is.",
    src: "/videos/vid2.mp4",
  },
  {
    title: "The loss is checked",
    description: "Rainfall records and a field sensor confirm it.",
    src: "/videos/vid3.mp4",
  },
  {
    title: "Paid in 48 hours",
    description: "The payout goes straight to your bank by direct benefit transfer.",
    src: "/videos/vid4.mp4",
  },
];

export default function ScrollFrames() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const textTimerRef = useRef<number | null>(null);

  const [inView, setInView] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  // Staggers the active caption fade-in slightly behind the incoming video fade
  const [visibleTextStep, setVisibleTextStep] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Track viewport visibility and active scene index 0..3 from scroll position
  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;

    const updateStepFromScroll = () => {
      rafId = 0;
      const wrapper = wrapperRef.current;
      if (!wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      const vh = window.innerHeight || 1;

      // Smoothly expand & brighten the video stage while scrolling down from the Hero
      const enterProgress = Math.min(1, Math.max(0, 1 - rect.top / vh));
      const eased = 1 - Math.pow(1 - enterProgress, 2.2);
      if (stageRef.current) {
        const scale = 0.9 + eased * 0.1;
        const radius = Math.round((1 - eased) * 28);
        const yOffset = Math.round((1 - eased) * 28);
        const opacity = 0.32 + eased * 0.68;
        stageRef.current.style.transform = `translate3d(0, ${yOffset}px, 0) scale(${scale})`;
        stageRef.current.style.borderRadius = `${radius}px`;
        stageRef.current.style.opacity = String(opacity);
      }

      // Start playback only once the stage locks at full screen, never half-visible
      const visible = rect.top <= vh * 0.08 && rect.bottom >= vh * 0.45;
      setInView((prev) => (prev === visible ? prev : visible));

      const scrollable = wrapper.offsetHeight - vh;
      const progress = scrollable > 0 ? Math.min(Math.max(-rect.top, 0), scrollable) / scrollable : 0;

      const nextStep = Math.min(STEPS.length - 1, Math.max(0, Math.floor(progress * STEPS.length)));
      setActiveStep((prev) => (prev === nextStep ? prev : nextStep));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(updateStepFromScroll);
      }
    };

    updateStepFromScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [reducedMotion]);

  // Play active video from 0s on enter/change, pause inactive clips, hold final frame when ended
  useEffect(() => {
    if (reducedMotion) return;

    if (textTimerRef.current !== null) {
      window.clearTimeout(textTimerRef.current);
      textTimerRef.current = null;
    }

    videoRefs.current.forEach((video, idx) => {
      if (!video) return;
      video.muted = true;
      video.defaultMuted = true;
      if ((!inView || idx !== activeStep) && !video.paused) {
        video.pause();
      }
    });

    if (!inView) {
      setVisibleTextStep(null);
      return;
    }

    setVisibleTextStep(null);

    const currentVideo = videoRefs.current[activeStep];
    if (currentVideo) {
      currentVideo.muted = true;
      currentVideo.defaultMuted = true;
      try {
        currentVideo.currentTime = 0;
      } catch {
        // Metadata may still be loading; onLoadedData handles first playback cleanly
      }
      const playPromise = currentVideo.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          setVisibleTextStep(activeStep);
        });
      }
    }

    textTimerRef.current = window.setTimeout(() => {
      setVisibleTextStep(activeStep);
      textTimerRef.current = null;
    }, 200);

    return () => {
      if (textTimerRef.current !== null) {
        window.clearTimeout(textTimerRef.current);
        textTimerRef.current = null;
      }
    };
  }, [activeStep, inView, reducedMotion]);

  // Reduced-motion fallback: static frames and clean plain-text steps
  if (reducedMotion) {
    return (
      <section id="how-it-works" className="bg-[#0d1710] py-24 md:py-32">
        <div className="mx-auto max-w-6xl px-6">
          <ol className="grid grid-cols-1 gap-10 md:grid-cols-2">
            {STEPS.map((step) => (
              <li key={step.title} className="overflow-hidden rounded-2xl bg-[#132018]">
                <video
                  src={step.src}
                  muted
                  playsInline
                  preload="metadata"
                  className="aspect-video w-full object-cover"
                />
                <div className="p-7 text-center">
                  <h2 className="font-serif text-2xl font-medium tracking-[-0.015em] text-[#ffffff]">
                    {step.title}
                  </h2>
                  <p className="mx-auto mt-2.5 max-w-[40ch] text-sm leading-relaxed text-[#f7f5ef]/85">
                    {step.description}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    );
  }

  return (
    <section id="how-it-works" ref={wrapperRef} className="relative h-[180vh] bg-[#0d1710]">
      <div className="sticky top-0 h-[100svh] w-full overflow-hidden bg-[#0d1710]">
        <div
          ref={stageRef}
          className="relative h-full w-full overflow-hidden will-change-transform"
        >
          {/* Stacked scene videos: active scene fades in, plays cleanly, then holds until next scroll */}
          {STEPS.map((step, index) => {
            const isActive = index === activeStep;
            return (
              <video
                key={step.title}
                ref={(el) => {
                  videoRefs.current[index] = el;
                }}
                src={step.src}
                muted
                playsInline
                preload="auto"
                aria-hidden={!isActive}
                onLoadedData={(e) => {
                  if (isActive && inView && e.currentTarget.paused) {
                    e.currentTarget.muted = true;
                    e.currentTarget.play().catch(() => {});
                  }
                }}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ease-in-out ${
                  isActive ? "z-[1] opacity-100" : "z-0 opacity-0"
                }`}
              />
            );
          })}

          {/* Smooth forest-green fades so Hero and following sections blend without seams */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 z-[2] h-32 bg-gradient-to-b from-[#0d1710] via-[#0d1710]/45 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-72 bg-gradient-to-t from-[#0d1710] via-[#0d1710]/75 to-transparent"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[2]"
            style={{
              background:
                "radial-gradient(75% 60% at 50% 82%, rgba(13,23,16,0.68) 0%, rgba(13,23,16,0.22) 60%, rgba(13,23,16,0) 100%)",
            }}
          />

          {/* Centered lower-third editorial captions matching the Meadow Hero typography */}
          <div className="relative z-10 mx-auto flex h-full max-w-6xl items-end justify-center px-6 pb-14 text-center sm:pb-20">
            <div className="relative min-h-[150px] w-full max-w-2xl sm:min-h-[168px]">
              {STEPS.map((step, index) => {
                const isShowing = visibleTextStep === index;
                return (
                  <div
                    key={step.title}
                    aria-hidden={!isShowing}
                    className={`absolute inset-x-0 bottom-0 transition-all duration-500 ease-out ${
                      isShowing
                        ? "translate-y-0 opacity-100 delay-75"
                        : "pointer-events-none translate-y-3 opacity-0"
                    }`}
                  >
                    <p className="mb-3 text-sm font-medium text-[#c9a961] tabular-nums">
                      Step {index + 1} of {STEPS.length}
                    </p>
                    <h2
                      className="mx-auto max-w-[780px] font-serif font-medium leading-[1.08] tracking-[-0.015em] text-[#ffffff]"
                      style={{ fontSize: "clamp(2.1rem, 4.4vw, 3.5rem)" }}
                    >
                      {step.title}
                    </h2>
                    <p className="mx-auto mt-3.5 max-w-[50ch] text-base leading-relaxed text-[#f7f5ef]/85 sm:text-lg">
                      {step.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
