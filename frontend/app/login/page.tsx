"use client";

import React, { useState, useEffect, useRef, Suspense } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Loader2,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  ArrowLeft,
  Sprout,
  Landmark,
} from "lucide-react";

import { isProduction } from "@/lib/runtime";
import { Brand } from "@/components/brand";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

// The meadow is a WebGL scene: client only, and never part of the server render.
const LifelikeMeadow = dynamic(() => import("@/components/LifelikeMeadow"), {
  ssr: false,
  loading: () => null,
});

function LoginContent() {
  const searchParams = useSearchParams();
  const roleParam = searchParams.get("role");

  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [role, setRole] = useState<"farmer" | "officer">(
    roleParam === "officer" ? "officer" : "farmer"
  );
  const [phone, setPhone] = useState<string>(isProduction ? "" : "9876543210");
  const [otp, setOtp] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isNetworkError, setIsNetworkError] = useState<boolean>(false);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [timer, setTimer] = useState<number>(300); // 5 minutes
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);

  // Seed the local test numbers in development only.
  useEffect(() => {
    if (isProduction) return;
    setPhone(role === "officer" ? "9876543299" : "9876543210");
  }, [role]);

  // Countdown timer logic when on OTP step
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (step === "otp" && timer > 0) {
      interval = setInterval(() => {
        setTimer((prev) => prev - 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [step, timer]);

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.replace(/\D/g, "").slice(0, 10);
    setPhone(value);
    if (error) {
      setError(null);
      setIsNetworkError(false);
    }
  };

  /** OTP is stored as one string; each box renders one digit. */
  function setOtpAt(index: number, raw: string) {
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      const next = otp.split("");
      next[index] = "";
      setOtp(next.join("").slice(0, 6));
      return;
    }
    if (digits.length > 1) {
      setOtp(digits.slice(0, 6));
      otpRefs.current[Math.min(digits.length, 5)]?.focus();
    } else {
      const next = otp.split("");
      next[index] = digits;
      setOtp(next.join("").slice(0, 6));
      if (index < 5) otpRefs.current[index + 1]?.focus();
    }
    if (error) {
      setError(null);
      setIsNetworkError(false);
    }
  }

  function handleOtpKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !e.currentTarget.value && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
    if (e.key === "ArrowLeft" && index > 0) otpRefs.current[index - 1]?.focus();
    if (e.key === "ArrowRight" && index < 5) otpRefs.current[index + 1]?.focus();
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const digits = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!digits) return;
    setOtp(digits);
    if (error) {
      setError(null);
      setIsNetworkError(false);
    }
    otpRefs.current[Math.min(digits.length, 5)]?.focus();
  }

  const handleRoleChange = (next: "farmer" | "officer") => {
    setRole(next);
    if (!isProduction) setPhone(next === "officer" ? "9876543299" : "9876543210");
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setIsNetworkError(false);
    setInfoMessage(null);

    const cleanPhone = phone.replace(/\D/g, "").slice(0, 10);
    if (cleanPhone.length !== 10) {
      setError("Enter the 10-digit mobile number registered on your crop insurance policy.");
      return;
    }

    setLoading(true);
    try {
      const checkRes = await fetch(`${API_BASE}/auth/check-phone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone }),
      }).catch(() => null);

      if (!checkRes) {
        setIsNetworkError(true);
        setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
        setLoading(false);
        return;
      }

      const checkData = await checkRes.json();
      if (!checkRes.ok || !checkData.exists) {
        setError(checkData.detail || "Mobile number not registered. Contact your block agriculture officer.");
        setLoading(false);
        return;
      }

      const sendRes = await fetch(`${API_BASE}/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone }),
      }).catch(() => null);

      if (!sendRes) {
        setIsNetworkError(true);
        setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
        setLoading(false);
        return;
      }

      const sendData = await sendRes.json();
      if (!sendRes.ok) {
        setError(sendData.detail || "Failed to dispatch OTP. Please try again.");
        setLoading(false);
        return;
      }

      if (isProduction) {
        setInfoMessage(
          sendData.delivered === true
            ? `A 6-digit verification code has been sent to +91 ${cleanPhone}.`
            : `We could not deliver an SMS to +91 ${cleanPhone} right now. Please try again in a minute.`
        );
      } else {
        const otpCode = sendData.otp_code || "123456";
        const smsArrived = sendData.delivered === true;
        setInfoMessage(
          smsArrived
            ? `Code sent by SMS to +91 ${cleanPhone}. Enter the code you received on your phone.`
            : `SMS was not delivered by the gateway — use this local test code: ${otpCode}`
        );
        setOtp(smsArrived ? "" : otpCode);
      }

      setStep("otp");
      setTimer(300);
    } catch {
      setIsNetworkError(true);
      setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
    } finally {
      setLoading(false);
    }
  };

  const handleInstantDemoLogin = async (demoPhone: string) => {
    setError(null);
    setIsNetworkError(false);
    setLoading(true);
    try {
      await fetch(`${API_BASE}/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: demoPhone }),
      });

      const verifyRes = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: demoPhone, otp: "123456" }),
      });

      if (!verifyRes.ok) {
        setError("Instant login failed. Please try normal OTP verification.");
        setLoading(false);
        return;
      }

      const data = await verifyRes.json();
      localStorage.removeItem("agrisense_cached_farms");
      localStorage.removeItem("agrisense_cached_claims");
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      localStorage.setItem("user_role", data.user.role);
      if (data.user.id != null) localStorage.setItem("farmer_id", String(data.user.id));
      localStorage.setItem("user_name", data.user.full_name || data.user.phone);
      localStorage.setItem("user_phone", demoPhone.replace(/\D/g, "").slice(-10));
      document.cookie = `access_token=${data.access_token}; path=/; max-age=604800; SameSite=Lax`;
      document.cookie = `user_role=${data.user.role}; path=/; max-age=604800; SameSite=Lax`;

      if (data.user.role === "officer" || data.user.role === "admin") {
        window.location.href = "/dashboard/officer/claims";
      } else {
        window.location.href = "/dashboard/farmer";
      }
    } catch {
      setIsNetworkError(true);
      setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setIsNetworkError(false);

    if (otp.length !== 6) {
      setError("Please enter the 6-digit OTP code.");
      return;
    }

    setLoading(true);
    try {
      const verifyRes = await fetch(`${API_BASE}/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, otp }),
      }).catch(() => null);

      if (!verifyRes) {
        setIsNetworkError(true);
        setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
        setLoading(false);
        return;
      }

      const data = await verifyRes.json();
      if (!verifyRes.ok) {
        setError(data.detail || "Invalid OTP code. Check backend console for the generated code.");
        setLoading(false);
        return;
      }

      localStorage.removeItem("agrisense_cached_farms");
      localStorage.removeItem("agrisense_cached_claims");
      localStorage.setItem("access_token", data.access_token);
      localStorage.setItem("refresh_token", data.refresh_token);
      localStorage.setItem("user_role", data.user.role);
      if (data.user.id != null) localStorage.setItem("farmer_id", String(data.user.id));
      localStorage.setItem("user_name", data.user.full_name || data.user.phone);
      localStorage.setItem("user_phone", phone.replace(/\D/g, "").slice(-10));
      document.cookie = `access_token=${data.access_token}; path=/; max-age=604800; SameSite=Lax`;
      document.cookie = `user_role=${data.user.role}; path=/; max-age=604800; SameSite=Lax`;

      if (data.user.role === "officer" || data.user.role === "admin") {
        window.location.href = "/dashboard/officer/claims";
      } else {
        window.location.href = "/dashboard/farmer";
      }
    } catch {
      setIsNetworkError(true);
      setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (timer > 240) return;
    setError(null);
    setIsNetworkError(false);
    setLoading(true);
    try {
      const sendRes = await fetch(`${API_BASE}/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      }).catch(() => null);

      if (!sendRes) {
        setIsNetworkError(true);
        setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
        return;
      }

      const sendData = await sendRes.json();
      if (sendRes.ok) {
        if (!isProduction) setOtp(sendData.delivered === true ? "" : sendData.otp_code || "");
        setInfoMessage(
          sendData.delivered === true
            ? "New OTP sent by SMS to your registered mobile number. Enter the code you received."
            : isProduction
            ? "We could not deliver an SMS right now. Please try again in a minute."
            : `SMS was not delivered by the gateway — use this local test code: ${sendData.otp_code}`
        );
        setTimer(300);
        otpRefs.current[0]?.focus();
      } else {
        setError(sendData.detail || "Failed to resend OTP.");
      }
    } catch {
      setIsNetworkError(true);
      setError("Backend server offline. Start it with: uvicorn app.main:app --reload --port 8000");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[#0f1a14] text-cream">
      <div className="fixed inset-0 z-0" aria-hidden="true">
        <LifelikeMeadow
          palette={{ sky: "golden", grass: "summer", flowers: "wild" }}
          meadow={{ grass: 6, flowers: 5, trees: 5, butterflies: 4 }}
          look={{ focus: 4, glow: 3, rays: 3, grain: 2, vignette: 2 }}
          wind={4}
          advanced={{ quality: "medium", pixelRatio: 1.25 }}
          style={{ width: "100%", height: "100%", aspectRatio: "auto" }}
        />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,18,12,0.55)_0%,rgba(8,18,12,0.38)_42%,rgba(8,18,12,0.78)_100%)]" />
      </div>

      <header className="relative z-20">
        <div className="mx-auto flex h-[72px] w-full max-w-[1200px] items-center justify-between px-5 sm:px-8">
          <Brand href="/" className="transition-opacity hover:opacity-85" />
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm text-muted transition-colors hover:text-cream"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to home
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-[440px]">
          <div className="relative rounded-[20px] border border-white/15 bg-[rgba(8,20,13,0.42)] p-5 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.85)] backdrop-blur-2xl sm:p-7">
            <div className="space-y-2 text-center">
              <h1 className="serif text-[32px] leading-tight text-cream sm:text-[38px]">
                Welcome back
              </h1>
              <p className="mx-auto max-w-[36ch] text-[14.5px] leading-relaxed text-cream/70">
                Sign in to manage your plot, claims and payouts.
              </p>
            </div>

            <div
              className="mt-5 flex items-center justify-center gap-2.5 text-[12px] font-medium"
              aria-hidden="true"
            >
              <span
                className={`flex items-center gap-2 rounded-full px-3 py-1 transition-colors ${
                  step === "phone" ? "bg-primary text-on-gold" : "text-muted"
                }`}
              >
                <span
                  className={`grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold ${
                    step === "phone" ? "bg-bg/20 text-on-gold" : "border border-white/25"
                  }`}
                >
                  1
                </span>
                Mobile number
              </span>
              <span className="h-px w-5 bg-white/15" />
              <span
                className={`flex items-center gap-2 rounded-full px-3 py-1 transition-colors ${
                  step === "otp" ? "bg-primary text-on-gold" : "text-muted"
                }`}
              >
                <span
                  className={`grid h-4 w-4 place-items-center rounded-full text-[10px] font-bold ${
                    step === "otp" ? "bg-bg/20 text-on-gold" : "border border-white/25"
                  }`}
                >
                  2
                </span>
                Verify code
              </span>
            </div>

            <div className="mt-5 space-y-4">
              <div className="space-y-2">
                <p className="text-[13px] font-medium text-cream">Sign in as</p>
                <div
                  role="group"
                  aria-label="Sign in as"
                  className="grid grid-cols-2 gap-1 rounded-full border border-white/12 bg-black/20 p-1"
                >
                  {[
                    { key: "farmer" as const, label: "Farmer", Icon: Sprout },
                    { key: "officer" as const, label: "Officer", Icon: Landmark },
                  ].map(({ key, label, Icon }) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleRoleChange(key)}
                      aria-pressed={role === key}
                      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-3 text-sm transition-all duration-200 ${
                        role === key
                          ? "bg-primary font-medium text-on-gold shadow-sm"
                          : "text-muted hover:bg-white/5 hover:text-cream"
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="space-y-2 rounded-xl border border-problem/35 bg-problem-soft p-3.5 text-sm text-problem"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="leading-relaxed">{error}</span>
                  </div>
                  {isNetworkError && (
                    <button
                      type="button"
                      onClick={() => {
                        if (step === "phone") handleSendOtp();
                        else handleVerifyOtp();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-problem/40 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-problem/10"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Retry connection
                    </button>
                  )}
                </div>
              )}

              {infoMessage && (
                <div className="flex items-start gap-2.5 rounded-xl border border-ok/30 bg-ok-soft p-3.5 text-sm text-ok">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="leading-relaxed">{infoMessage}</span>
                </div>
              )}

              {step === "phone" ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div>
                    <label
                      htmlFor="phone"
                      className="mb-2 block text-[13px] font-medium text-cream"
                    >
                      Registered mobile number
                    </label>
                    <div className="flex items-stretch overflow-hidden rounded-xl border border-white/15 bg-black/25 transition-all duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
                      <span className="flex items-center border-r border-white/10 px-4 text-[15px] font-medium text-muted">
                        +91
                      </span>
                      <input
                        type="tel"
                        id="phone"
                        value={phone}
                        onChange={handlePhoneChange}
                        placeholder="10-digit number"
                        className="w-full bg-transparent px-4 py-3.5 text-[15px] tracking-[0.06em] text-cream placeholder:text-white/35 focus:outline-none"
                        maxLength={10}
                        inputMode="numeric"
                        autoComplete="tel-national"
                        required
                      />
                      {phone.length === 10 && (
                        <span className="flex items-center pr-4">
                          <CheckCircle2 className="h-4 w-4 text-ok" aria-hidden="true" />
                        </span>
                      )}
                    </div>
                    <p className="mt-2 text-xs text-cream/60">
                      We&apos;ll send a 6-digit verification code to this number.
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="ds-btn ds-btn-primary w-full"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Sending code…
                      </>
                    ) : (
                      <>
                        Continue
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <label
                        htmlFor="otp-0"
                        className="block text-[13px] font-medium text-cream"
                      >
                        6-digit verification code
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setStep("phone");
                          setError(null);
                          setIsNetworkError(false);
                        }}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Change number
                      </button>
                    </div>
                    <p className="mb-3 text-xs text-cream/65">
                      Code sent to{" "}
                      <span className="font-medium text-cream">+91 {phone}</span>
                    </p>
                    <div className="flex justify-between gap-2">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <input
                          key={i}
                          ref={(el) => {
                            otpRefs.current[i] = el;
                          }}
                          id={`otp-${i}`}
                          type="text"
                          inputMode="numeric"
                          autoComplete={i === 0 ? "one-time-code" : "off"}
                          aria-label={`Digit ${i + 1} of 6`}
                          value={otp[i] ?? ""}
                          onChange={(e) => setOtpAt(i, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(i, e)}
                          onPaste={handleOtpPaste}
                          maxLength={6}
                          autoFocus={i === 0}
                          className="h-[56px] w-full min-w-0 rounded-xl border border-white/15 bg-black/25 text-center font-mono text-[22px] text-cream transition-all duration-150 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
                        />
                      ))}
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            timer > 0 ? "bg-ok" : "bg-problem"
                          }`}
                        />
                        Expires in{" "}
                        <strong className="font-mono font-semibold tabular-nums text-cream">
                          {formatTimer(timer)}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={handleResendOtp}
                        disabled={timer > 240 || loading}
                        className="font-medium text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:text-muted disabled:no-underline"
                      >
                        Resend code
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || otp.length !== 6}
                    className="ds-btn ds-btn-primary w-full"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Verifying…
                      </>
                    ) : (
                      <>
                        Verify and continue
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              )}

              <p className="text-center text-[11.5px] leading-relaxed text-cream/55">
                OTP-only sign in. We never ask for passwords or payment details.
              </p>

              {!isProduction && (
                <div className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 pt-3 text-[11px] text-muted">
                  <span className="rounded-full border border-white/15 px-2 py-0.5 font-medium">
                    DEV
                  </span>
                  <button
                    type="button"
                    onClick={() => handleInstantDemoLogin("9876543210")}
                    className="rounded-full border border-white/15 px-2.5 py-1 transition-colors hover:border-primary/50 hover:text-cream"
                  >
                    Farmer demo
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInstantDemoLogin("9876543299")}
                    className="rounded-full border border-white/15 px-2.5 py-1 transition-colors hover:border-primary/50 hover:text-cream"
                  >
                    Officer demo
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="mt-5 flex flex-col items-center justify-between gap-2 px-1 text-[12px] text-muted sm:flex-row">
            <span>Personal data processed under the DPDP Act, 2023.</span>
            <span className="flex items-center gap-4">
              <Link href="/privacy" className="underline underline-offset-4 hover:text-cream">
                Privacy
              </Link>
              <Link href="/terms" className="underline underline-offset-4 hover:text-cream">
                Terms
              </Link>
            </span>
          </div>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/10 py-4 text-center text-[12px] text-muted">
        AgriSense AI · Parametric crop insurance pilot
      </footer>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#0f1a14]">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
