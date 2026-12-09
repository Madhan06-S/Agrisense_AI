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
    description:
      "Draw your field boundary once and upload one geotagged photo of flood, drought, storm, pest or fire damage.",
    src: "/videos/vid1.config.mp4",
  },
  {
    title: "We scan from space",
    description:
      "Satellites check crop greenness, flood radar, heat and soil moisture alongside local weather records.",
    src: "/videos/vid2.mp4",
  },
  {
    title: "AI scores your claim",
    description:
      "All readings form a 0 to 100 AI score: Green closes healthy plots, Yellow sends an officer with GPS, Red confirms loss.",
    src: "/videos/vid3.mp4",
  },
  {
    title: "Paid in 48 hours",
    description:
      "Once a Red signal confirms severe damage, payout goes straight to your bank by direct benefit transfer.",
    src: "/videos/vid4.mp4",
  },
];

// Normalized scroll positions inside the section for steps 0..3
const STEP_ANCHORS = [0.06, 0.34, 0.62, 0.9];

export default function ScrollFrames() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const textTimerRef = useRef<number | null>(null);

  // Refs for clean one-scroll-per-step stepping (Mac trackpad inertia safe)
  const activeStepRef = useRef(0);
  const inViewRef = useRef(false);
  const lockUntilRef = useRef(0);
  const lastWheelTimeRef = useRef(0);
  const lastWheelAbsRef = useRef(0);
  const gestureConsumedRef = useRef(false);

  const [inView, setInView] = useState(false);
  const [activeStep, setActiveStep] = useState(0);
  const [visibleTextStep, setVisibleTextStep] = useState<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Scroll smoothly to a normalized target inside `#how-it-works` or just past it
  const scrollToSectionTarget = (targetY: number, lockMs = 700) => {
    lockUntilRef.current = performance.now() + lockMs;
    window.scrollTo({ top: targetY, behavior: "smooth" });
  };

  // Track entrance visual reveal, active step 0..3, and clean full-screen visibility
  useEffect(() => {
    if (reducedMotion) return;
    let rafId = 0;

    const updateStepFromScroll = () => {
      rafId = 0;
      const wrapper = wrapperRef.current;
      if (!wrapper) return;

      const rect = wrapper.getBoundingClientRect();
      const vh = window.innerHeight || 1;

      // Hero -> Video smooth scale/expand transition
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

      // Start video playback only once the stage fills the viewport cleanly
      const visible = rect.top <= vh * 0.08 && rect.bottom >= vh * 0.45;
      inViewRef.current = visible;
      setInView((prev) => (prev === visible ? prev : visible));

      const scrollable = wrapper.offsetHeight - vh;
      const progress = scrollable > 0 ? Math.min(Math.max(-rect.top, 0), scrollable) / scrollable : 0;

      const nextStep = Math.min(STEPS.length - 1, Math.max(0, Math.floor(progress * STEPS.length)));
      activeStepRef.current = nextStep;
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

  // Enforce strictly ONE step per wheel/trackpad/keypad gesture so Step 1 is never skipped
  useEffect(() => {
    if (reducedMotion) return;

    const handleStepMove = (direction: 1 | -1): boolean => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return false;

      const rect = wrapper.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const wrapperTop = rect.top + window.scrollY;
      const scrollable = Math.max(0, wrapper.offsetHeight - vh);
      if (scrollable <= 0) return false;

      // Case A: Approaching Step 1 from the Hero -> snap cleanly onto Step 1 first
      if (direction === 1 && rect.top > 8 && rect.top < vh * 0.85) {
        scrollToSectionTarget(wrapperTop + STEP_ANCHORS[0] * scrollable, 750);
        return true;
      }

      // Case B: Returning up from Section 3 -> land cleanly on Step 4 first
      if (direction === -1 && rect.bottom < vh - 8 && rect.bottom > vh * 0.15) {
        scrollToSectionTarget(wrapperTop + STEP_ANCHORS[STEPS.length - 1] * scrollable, 750);
        return true;
      }

      // Case C: Inside the pinned video stage -> step cleanly one scene at a time
      const isPinned = rect.top <= 12 && rect.bottom >= vh - 12;
      if (!isPinned && !inViewRef.current) return false;

      const cur = activeStepRef.current;
      if (direction === 1) {
        if (cur < STEPS.length - 1) {
          scrollToSectionTarget(wrapperTop + STEP_ANCHORS[cur + 1] * scrollable, 700);
          return true;
        }
        // Step 4 -> exit smoothly down to the next section
        scrollToSectionTarget(wrapperTop + wrapper.offsetHeight, 650);
        return true;
      }

      // direction === -1
      if (cur > 0) {
        scrollToSectionTarget(wrapperTop + STEP_ANCHORS[cur - 1] * scrollable, 700);
        return true;
      }
      // Step 1 -> exit smoothly back up to the Hero
      scrollToSectionTarget(0, 700);
      return true;
    };

    const onWheel = (e: WheelEvent) => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;

      const absY = Math.abs(e.deltaY);
      if (absY < 2) return;

      const now = performance.now();
      const timeGap = now - lastWheelTimeRef.current;
      lastWheelTimeRef.current = now;

      // Detect whether a new physical swipe started (pause >= 140ms, or clear force spike)
      const isNewGesture =
        timeGap >= 140 || (absY > lastWheelAbsRef.current * 1.75 && absY > 24 && now >= lockUntilRef.current);
      lastWheelAbsRef.current = absY;

      if (isNewGesture) {
        gestureConsumedRef.current = false;
      }

      // Absorb trailing trackpad inertia while transitioning or after the swipe already stepped
      const rect = wrapper.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const nearOrInside = rect.top < vh * 0.85 && rect.bottom > vh * 0.15;
      if (!nearOrInside) return;

      if (now < lockUntilRef.current || gestureConsumedRef.current) {
        e.preventDefault();
        return;
      }

      const dir: 1 | -1 = e.deltaY > 0 ? 1 : -1;
      if (handleStepMove(dir)) {
        gestureConsumedRef.current = true;
        e.preventDefault();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "PageDown" &&
        e.key !== "PageUp" &&
        e.key !== " "
      ) {
        return;
      }

      const now = performance.now();
      if (now < lockUntilRef.current) {
        const wrapper = wrapperRef.current;
        if (wrapper) {
          const rect = wrapper.getBoundingClientRect();
          const vh = window.innerHeight || 1;
          if (rect.top < vh * 0.85 && rect.bottom > vh * 0.15) {
            e.preventDefault();
          }
        }
        return;
      }

      const dir: 1 | -1 =
        e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey) ? -1 : 1;
      if (handleStepMove(dir)) {
        e.preventDefault();
      }
    };

    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [reducedMotion]);

  // Play active video from 0s on enter/change, pause inactive or out-of-view clips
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
            {STEPS.map((step, index) => (
              <li key={step.title} className="overflow-hidden rounded-2xl bg-[#132018]">
                <video
                  src={step.src}
                  muted
                  playsInline
                  preload="metadata"
                  className="aspect-video w-full object-cover"
                />
                <div className="p-7 text-center">
                  <p className="mb-2 text-xs font-medium text-[#c9a961] tabular-nums">
                    Step {index + 1} of {STEPS.length}
                  </p>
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
    <section id="how-it-works" ref={wrapperRef} className="relative h-[300vh] bg-[#0d1710]">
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
            <div className="relative min-h-[150px] w-full max-w-4xl sm:min-h-[168px]">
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
                      className="mx-auto font-serif font-medium leading-[1.1] tracking-[-0.015em] text-[#ffffff] sm:whitespace-nowrap"
                      style={{ fontSize: "clamp(1.75rem, 3.8vw, 3.25rem)" }}
                    >
                      {step.title}
                    </h2>
                    <p className="mx-auto mt-3.5 max-w-[56ch] text-base leading-relaxed text-[#f7f5ef]/85 sm:text-lg">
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
