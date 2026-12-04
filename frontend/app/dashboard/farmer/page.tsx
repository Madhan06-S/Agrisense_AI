"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Shield,
  CheckCircle2,
  Plus,
  Loader2,
  AlertTriangle,
  LogOut,
  RefreshCw,
  CloudRain,
  ChevronRight,
  HelpCircle,
  Sprout,
  X,
  User,
  Wallet,
  Camera,
  ClipboardCheck,
} from "lucide-react";
import Link from "next/link";
import FloatingVoiceCopilot from "@/components/FloatingVoiceCopilot";
import GovFooter from "@/components/GovFooter";
import NotificationBell from "@/components/NotificationBell";
import ExplainableCreditScoreSection from "@/components/ExplainableCreditScoreSection";
import { translations, Language } from "@/lib/i18n";
import { apiFetch } from "@/lib/api";

interface Claim {
  id: number;
  claim_type: string;
  status: string;
  ai_score: number | null;
  submitted_at: string;
  farm_name?: string;
  farmer_name?: string;
}

interface Farm {
  id: number;
  name: string;
  crop_type: string;
  area_hectares?: number;
  insurance_policy_number?: string;
}

interface SatelliteData {
  ndvi?: number;
  ndvi_mean?: number;
  acquisition_date?: string;
  source?: string;
  provenance?: string;
}

interface WeatherData {
  rainfall_48h?: number;
  temperature?: number;
  wind_speed?: number;
  humidity?: number;
  source?: string;
  status?: string;
}

type AnswerTone = "good" | "bad" | "none";

/** Claim status written the way a farmer would say it. */
function claimStatusPlain(status: string): { text: string; tone: AnswerTone } {
  switch (status) {
    case "approved":
    case "payout_processed":
    case "paid":
      return { text: "Approved — money is being sent", tone: "good" };
    case "rejected":
      return { text: "Not approved — you can appeal", tone: "bad" };
    case "under_review":
    case "field_visit_required":
    case "pending_evidence":
      return { text: "An officer will visit your field", tone: "none" };
    default:
      return { text: "Submitted — we are checking", tone: "none" };
  }
}

/** Damage score may arrive as 0–1 or 0–100; show it as a whole percentage. */
function damagePercent(score: number | null | undefined): string | null {
  if (score === null || score === undefined) return null;
  return `${Math.round(score <= 1 ? score * 100 : score)}%`;
}

/** Damage type in everyday words. */
function claimTypePlain(type?: string): string {
  const t = (type || "").toLowerCase();
  if (t.includes("drought") || t.includes("dry")) return "Too little rain (drought)";
  if (t.includes("flood") || t.includes("water")) return "Flood in the field";
  if (t.includes("pest") || t.includes("insect")) return "Insects or pests";
  if (t.includes("hail")) return "Hail damage";
  if (t.includes("disease")) return "Crop disease";
  if (!type) return "Crop damage";
  return type.charAt(0).toUpperCase() + type.slice(1);
}

const TONE_STYLES: Record<AnswerTone, { pill: string; dot: string; card: string; text: string }> = {
  good: {
    pill: "bg-emerald-100 text-emerald-800",
    dot: "bg-emerald-500",
    card: "bg-white border-emerald-200",
    text: "text-emerald-700",
  },
  bad: {
    pill: "bg-amber-100 text-amber-900",
    dot: "bg-amber-500",
    card: "bg-white border-amber-200",
    text: "text-amber-700",
  },
  none: {
    pill: "bg-slate-100 text-slate-600",
    dot: "bg-slate-400",
    card: "bg-white border-slate-200",
    text: "text-slate-600",
  },
};

export default function FarmerDashboard() {
  const router = useRouter();
  const [lang, setLang] = useState<Language>("en");
  const [userName, setUserName] = useState("Farmer");

  const [claims, setClaims] = useState<Claim[]>([]);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [farmRiskLoading, setFarmRiskLoading] = useState(false);

  // Live farm risk data states
  const [satelliteData, setSatelliteData] = useState<SatelliteData | null>(null);
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [recommendation, setRecommendation] = useState<string>("");
  const [satStatus, setSatStatus] = useState<{ source: string; last_live_fetch: string | null }>({
    source: "archive_fallback",
    last_live_fetch: null,
  });

  // SMS Advisory States
  const [smsSending, setSmsSending] = useState(false);
  const [smsModal, setSmsModal] = useState<{ open: boolean; message: string; mobile: string; channel: string } | null>(
    null
  );

  const [stats, setStats] = useState({
    totalFarms: 0,
    activeClaims: 0,
    approvedClaims: 0,
    pendingPayout: 0,
  });

  const handleLogout = () => {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    router.push("/");
  };

  useEffect(() => {
    const name = localStorage.getItem("user_name") || "Farmer";
    setUserName(name);
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (typeof document !== "undefined") document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [lang]);

  async function refreshClaims() {
    try {
      const claimsRes = await apiFetch("/claims");
      const claimsList = await claimsRes.json();
      setClaims(claimsList);
      const approved = claimsList.filter((c: Claim) => c.status === "approved").length;
      const active = claimsList.filter((c: Claim) => ["submitted", "under_review"].includes(c.status)).length;
      setStats((s) => ({ ...s, activeClaims: active, approvedClaims: approved }));
    } catch {}
  }

  async function fetchInitialData() {
    setLoading(true);
    try {
      let farmsList: Farm[] = [];
      try {
        const farmsRes = await apiFetch("/farms");
        farmsList = await farmsRes.json();
      } catch (err) {
        console.warn("Backend farms fetch failed:", err);
      }
      setFarms(farmsList);

      let claimsList: Claim[] = [];
      try {
        const claimsRes = await apiFetch("/claims");
        claimsList = await claimsRes.json();
      } catch (err) {}
      setClaims(claimsList);

      const approved = claimsList.filter((c: Claim) => c.status === "approved").length;
      const active = claimsList.filter((c: Claim) => ["submitted", "under_review"].includes(c.status)).length;

      setStats({
        totalFarms: farmsList.length,
        activeClaims: active,
        approvedClaims: approved,
        pendingPayout: 0,
      });

      if (farmsList.length > 0) {
        const firstFarmId = farmsList[0].id;
        setSelectedFarmId(firstFarmId);
        await fetchFarmRiskSummary(firstFarmId);
      } else {
        setSelectedFarmId(null);
      }
    } catch (e) {
      console.error("Dashboard load error:", e);
    } finally {
      setLoading(false);
    }
  }

  async function fetchFarmRiskSummary(farmId: number) {
    setFarmRiskLoading(true);
    try {
      apiFetch("/satellite/status")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data && data.source) {
            setSatStatus(data);
          }
        })
        .catch(() => {});

      try {
        const telemRes = await apiFetch(`/farms/${farmId}/telemetry`);
        if (telemRes.ok) {
          const telemData = await telemRes.json();
          setSatelliteData({
            ndvi: telemData.satellite.ndvi,
            acquisition_date: telemData.satellite.acquisition_date,
            source: telemData.satellite.source,
          });
          setWeatherData({
            rainfall_48h: telemData.weather.rainfall_48h,
            temperature: telemData.weather.temperature,
            wind_speed: telemData.weather.wind_speed,
            humidity: telemData.weather.humidity,
            source: telemData.weather.source,
            status: telemData.weather.status,
          });
        }
      } catch (err) {
        console.warn("Telemetry fetch error:", err);
      }

      try {
        const adviseRes = await apiFetch(`/copilot/advise`, {
          method: "POST",
          body: JSON.stringify({ farm_id: farmId }),
        });
        const adviseData = await adviseRes.json();
        const topAdvice = adviseData?.advisories?.[0]?.english;
        const isRateLimit =
          typeof topAdvice === "string" &&
          /daily limit|try again tomorrow|quota/i.test(topAdvice);
        if (topAdvice && !isRateLimit) {
          setRecommendation(topAdvice);
        } else {
          setRecommendation(
            "Add your farm land so we can check it from the sky, then we will tell you what to do next."
          );
        }
      } catch {
        setRecommendation(
          "Add your farm land so we can check it from the sky, then we will tell you what to do next."
        );
      }
    } catch (err) {
      console.error("Farm risk summary error:", err);
    } finally {
      setFarmRiskLoading(false);
    }
  }

  async function handleSendSMSAdvisory() {
    if (!selectedFarmId) return;

    // Dispatch to the number the farmer signed in with, never a placeholder.
    const storedPhone = typeof window !== "undefined" ? localStorage.getItem("user_phone") : null;
    if (!storedPhone) {
      setSmsModal({
        open: true,
        message:
          "No registered mobile number is attached to this session. Sign in again with the number registered on your policy, or contact your block agriculture officer.",
        mobile: "",
        channel: "none",
      });
      return;
    }

    setSmsSending(true);
    try {
      const res = await apiFetch("/sms/advisory", {
        method: "POST",
        body: JSON.stringify({
          mobile: `+91${storedPhone}`,
          farm_id: selectedFarmId,
          language: "en-IN",
        }),
      });
      const data = await res.json();
      setSmsModal({
        open: true,
        message: data.message,
        mobile: data.mobile,
        channel: data.delivery_channel,
      });
    } catch (e) {
      console.error("SMS Advisory send error:", e);
    } finally {
      setSmsSending(false);
    }
  }

  const selectedFarmObj =
    farms.find((f) => f.id === selectedFarmId) ||
    farms[0] ||
    ({ name: "This farm", crop_type: "", insurance_policy_number: "" } as Farm);
  const ndviVal = typeof satelliteData?.ndvi === "number" ? satelliteData.ndvi : null;
  const isHealthy = ndviVal !== null ? ndviVal >= 0.35 : null;
  const rainVal = typeof weatherData?.rainfall_48h === "number" ? weatherData.rainfall_48h : null;

  const heroTone = ndviVal === null ? "none" : isHealthy ? "good" : "bad";
  const hero =
    ndviVal === null
      ? {
          bg: "from-slate-600 to-slate-700",
          title: "We have not checked this farm yet",
          body: satelliteData?.provenance === "unavailable"
            ? "We could not get a satellite reading for this farm yet. Tap Refresh to try again, or draw the farm boundary if it has not been registered."
            : "We have not checked this farm yet. Add your farm land so the satellite can look at it. Then you will see here if your crop is healthy.",
          icon: <HelpCircle className="w-10 h-10" />,
        }
      : isHealthy
      ? {
          bg: "from-[#15803d] to-[#0f5c2e]",
          title: "Your crop looks healthy",
          body: "The satellite sees enough green crop on your field. You do not need to file a claim today.",
          icon: <CheckCircle2 className="w-10 h-10" />,
        }
      : {
          bg: "from-[#c2760a] to-[#8f4f05]",
          title: "Your crop may be damaged",
          body: "The satellite sees less green crop than normal. You can tell us now and an officer will check your field.",
          icon: <AlertTriangle className="w-10 h-10" />,
        };

  const heroRefreshDisabled = farmRiskLoading || (ndviVal !== null && satelliteData?.provenance !== "unavailable");

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F5F7F2] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#15803d]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7F2] text-slate-900 font-sans flex flex-col justify-between">
      {/* Header */}
      <header className="bg-white border-b border-[#E4E9DF] sticky top-0 z-30">
        <div className="max-w-3xl mx-auto px-4 py-3 flex justify-between items-center gap-3">
          <Link href="/" className="flex items-center gap-2 shrink-0">
            <span className="w-8 h-8 rounded-xl bg-[#15803d] grid place-items-center">
              <Shield className="w-4.5 h-4.5 text-white" />
            </span>
            <span className="font-extrabold text-slate-900 text-base tracking-tight">
              AgriSense <span className="text-[#15803d]">AI</span>
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <NotificationBell onUnreadFound={refreshClaims} />
            <div className="flex items-center bg-slate-100 p-0.5 rounded-lg text-[11px] font-bold">
              <button
                onClick={() => setLang("en")}
                className={`px-2 py-1 rounded ${lang === "en" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
              >
                EN
              </button>
              <button
                onClick={() => setLang("hi")}
                className={`px-2 py-1 rounded ${lang === "hi" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}
              >
                हिं
              </button>
            </div>
            <Link
              href="/dashboard/farmer/profile"
              className="w-8 h-8 rounded-full bg-slate-100 grid place-items-center text-slate-600 hover:bg-slate-200"
              aria-label="My account"
            >
              <User className="w-4 h-4" />
            </Link>
            <button
              onClick={handleLogout}
              className="w-8 h-8 rounded-full bg-slate-100 grid place-items-center text-slate-600 hover:bg-slate-200"
              aria-label="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 flex-1 w-full space-y-7 pb-16">
        {/* HERO: the one thing a farmer must understand */}
        <section className={`rounded-3xl bg-gradient-to-br ${hero.bg} text-white p-6 shadow-2xl shadow-emerald-900/25 ring-1 ring-white/10`}>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-white/75">
              How your farm looks today
            </span>
            <button
              onClick={() => selectedFarmId && fetchFarmRiskSummary(selectedFarmId)}
              disabled={heroRefreshDisabled}
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 grid place-items-center disabled:opacity-30"
              aria-label="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${farmRiskLoading ? "animate-spin" : ""}`} />
            </button>
          </div>

          <div className="mt-4 flex items-start gap-4">
            <span className="shrink-0 w-16 h-16 rounded-full bg-white/20 grid place-items-center">{hero.icon}</span>
            <div className="min-w-0">
              <h1 className="text-2xl sm:text-3xl font-extrabold leading-tight">{hero.title}</h1>
              <p className="mt-1.5 text-sm text-white/90 leading-relaxed">{hero.body}</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            {farms.length > 0 ? (
              <label className="inline-flex items-center gap-2 rounded-full bg-white/15 hover:bg-white/20 px-3 py-1.5 text-xs font-semibold">
                <Sprout className="w-3.5 h-3.5" />
                <select
                  value={selectedFarmId ?? ""}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setSelectedFarmId(id);
                    fetchFarmRiskSummary(id);
                  }}
                  className="bg-transparent text-white font-semibold focus:outline-none [&>option]:text-slate-900"
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} · {f.crop_type}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span className="text-xs text-white/80">No farm added yet</span>
            )}

            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide">
              <span className={`w-1.5 h-1.5 rounded-full ${satStatus.source === "archive_fallback" ? "bg-white/60" : "bg-emerald-300"}`} />
              {satStatus.source === "archive_fallback" ? "Older photo" : "Today's photo"}
            </span>

            {ndviVal !== null && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-semibold">
                <span className={`w-1.5 h-1.5 rounded-full ${satelliteData?.provenance === "live" ? "bg-emerald-300" : "bg-white/60"}`} />
                {satelliteData?.provenance === "live" ? "Live satellite reading" : "Latest satellite reading"}
                {satelliteData?.acquisition_date ? ` · ${satelliteData.acquisition_date}` : ""}
              </span>
            )}
          </div>
        </section>

        {/* ONE BIG ACTION */}
        <Link
          href="/dashboard/farmer/claims/new"
          className="flex items-center gap-4 rounded-2xl bg-[#15803d] hover:bg-[#136f35] px-5 py-4 text-white shadow-md shadow-emerald-900/10 transition-colors"
        >
          <span className="shrink-0 w-11 h-11 rounded-xl bg-white/20 grid place-items-center">
            <Plus className="w-6 h-6" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-base font-bold">My crop is damaged — tell us</span>
            <span className="block text-xs text-emerald-100">Take 2 photos. It takes 2 minutes.</span>
          </span>
          <ChevronRight className="w-5 h-5 text-emerald-100" />
        </Link>

        {/* STEP 1: THREE PLAIN ANSWERS */}
        <section className="space-y-3">
          <StepHeading n={1} title="Three simple answers" hint="No numbers to work out. Just read the answer." />

          <div className="grid gap-3 sm:grid-cols-3">
            <AnswerCard
              icon={<Sprout className="w-5 h-5" />}
              question="Is my crop healthy?"
              answer={ndviVal === null ? "Not checked yet" : isHealthy ? "Yes, healthy" : "No, looks weak"}
              detail={
                ndviVal === null
                  ? "We need your farm land to check from the sky."
                  : isHealthy
                  ? "Your field has enough green crop."
                  : "Less green than normal for this crop."
              }
              tone={ndviVal === null ? "none" : isHealthy ? "good" : "bad"}
            />
            <AnswerCard
              icon={<CloudRain className="w-5 h-5" />}
              question="Did it rain?"
              answer={rainVal === null ? "No reading" : rainVal > 0 ? `${rainVal} mm rain` : "No rain"}
              detail={
                rainVal === null
                  ? "Weather reading is not available now."
                  : rainVal > 0
                  ? "Rain fell on your field in the last 2 days."
                  : "No rain in the last 2 days."
              }
              tone={rainVal === null ? "none" : rainVal > 0 ? "good" : "bad"}
            />
            <AnswerCard
              icon={<Shield className="w-5 h-5" />}
              question="Am I insured?"
              answer={selectedFarmObj.insurance_policy_number ? "Yes, insured" : "Not insured"}
              detail={
                selectedFarmObj.insurance_policy_number
                  ? `Policy ${selectedFarmObj.insurance_policy_number}`
                  : "Ask your officer to add a policy."
              }
              tone={selectedFarmObj.insurance_policy_number ? "good" : "none"}
            />
          </div>
        </section>

        {/* STEP 2: WHAT TO DO NEXT */}
        <section className="space-y-3">
          <StepHeading n={2} title="What to do next" hint="One step at a time. You cannot do it wrong." />

          <div className="premium-card p-5 space-y-4">
            <div className="flex items-start gap-3">
              <span className="shrink-0 w-9 h-9 rounded-full bg-emerald-50 grid place-items-center">
                <ClipboardCheck className="w-5 h-5 text-[#15803d]" />
              </span>
              <p className="text-sm text-slate-800 leading-relaxed">{recommendation}</p>
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-4">
              {[
                { icon: <Camera className="w-4 h-4" />, label: "You send photos" },
                { icon: <ClipboardCheck className="w-4 h-4" />, label: "Officer checks" },
                { icon: <Wallet className="w-4 h-4" />, label: "You get money" },
              ].map((s, i) => (
                <div key={s.label} className="text-center space-y-1.5">
                  <div className="mx-auto w-8 h-8 rounded-full bg-slate-100 grid place-items-center text-slate-600">
                    {s.icon}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-700 leading-tight">{s.label}</p>
                  <p className="text-[10px] text-slate-400">Step {i + 1}</p>
                </div>
              ))}
            </div>

            <Link
              href="/dashboard/farmer/copilot"
              className="flex items-center justify-between rounded-xl bg-slate-50 hover:bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-800"
            >
              Ask a question in your language
              <ChevronRight className="w-4 h-4 text-slate-400" />
            </Link>
          </div>
        </section>

        {/* FARM MANAGEMENT */}
        <section className="space-y-3">
          <StepHeading n={3} title="Your farms" hint="Register new farms and manage the ones you have." />

          <div className="flex gap-2">
            <Link
              href="/dashboard/farmer/farms"
              className="flex-1 rounded-xl bg-[#15803d] hover:bg-[#136f35] px-4 py-3 text-sm font-semibold text-white shadow-md shadow-emerald-900/10 transition-colors flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add or manage farms
            </Link>
          </div>
        </section>

        <hr className="border-[#E4E9DF]" />

        {/* STEP 3: CLAIMS AS CARDS */}
        <section className="space-y-3">
          <StepHeading n={3} title="Your claims" hint="Where each claim is right now." />

          {claims.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">You have not filed a claim yet</p>
              <p className="text-xs text-slate-500">If your crop is damaged, tell us and we will check your field.</p>
              <Link href="/dashboard/farmer/claims/new" className="inline-block text-xs font-bold text-[#15803d] hover:underline">
                File my first claim
              </Link>
            </div>
          ) : (
            <div className="space-y-2.5">
              {claims.map((claim) => {
                const st = claimStatusPlain(claim.status);
                const tone = TONE_STYLES[st.tone];
                return (
                  <Link
                    key={claim.id}
                    href={`/dashboard/farmer/claims/decision?claim_id=${claim.id}`}
                    className="block premium-card p-4 hover:border-emerald-300 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-bold text-slate-400">Claim #CLM-{claim.id}</span>
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${tone.pill}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${tone.dot}`} />
                        {st.text}
                      </span>
                    </div>
                    <div className="mt-2 flex items-end justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">{claimTypePlain(claim.claim_type)}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Filed {new Date(claim.submitted_at).toLocaleDateString()}
                          {damagePercent(claim.ai_score) ? ` · ${damagePercent(claim.ai_score)} damage found` : ""}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* HELP */}
        <details className="premium-card p-4 group">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-[#15803d]" />
              What do the words mean?
            </span>
            <span className="text-xs text-slate-500 group-open:hidden">Open</span>
            <span className="text-xs text-slate-500 hidden group-open:inline">Close</span>
          </summary>
          <dl className="mt-4 space-y-3 border-t border-slate-100 pt-4">
            {[
              {
                term: "Green crop (greenness)",
                text: "The satellite takes a photo of your field. Green means healthy crop. Less green means the crop may be weak.",
              },
              {
                term: "Today's photo / older photo",
                text: "Today's photo is a fresh picture from the satellite. Older photo means the newest picture we have is some days old.",
              },
              {
                term: "Officer visit",
                text: "A government officer comes to your field, sees the crop and takes a photo. Then the claim can be paid.",
              },
              {
                term: "Damage found",
                text: "How much of your crop looks damaged, from 0% to 100%. An officer always checks before money is paid.",
              },
            ].map((item) => (
              <div key={item.term}>
                <dt className="text-sm font-semibold text-slate-900">{item.term}</dt>
                <dd className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.text}</dd>
              </div>
            ))}
          </dl>
        </details>

        {/* Extra services, kept out of the main way */}
        <details className="premium-card p-4 group">
          <summary className="cursor-pointer list-none flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="w-4 h-4 text-[#15803d]" />
              Loan score, SMS advice and animal insurance
            </span>
            <span className="text-xs text-slate-500 group-open:hidden">Open</span>
            <span className="text-xs text-slate-500 hidden group-open:inline">Close</span>
          </summary>

          <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
            <ExplainableCreditScoreSection lang={lang} />

            <div className="rounded-xl border border-slate-200 p-3.5 space-y-1.5">
              <p className="text-sm font-bold text-slate-900">Get advice as an SMS</p>
              <p className="text-xs text-slate-600">
                No internet needed. We send a short weather message to the mobile number you signed in with.
              </p>
              <button
                onClick={handleSendSMSAdvisory}
                disabled={smsSending}
                className="mt-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 px-3 py-2 text-xs font-bold text-slate-800 disabled:opacity-50"
              >
                {smsSending ? "Sending…" : "Send me an SMS"}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 space-y-1">
              <p className="text-sm font-bold text-slate-900">Animal insurance (AFII)</p>
              <p className="text-xs text-slate-600">
                If you also keep animals, this pays you automatically when the grazing land becomes too dry for them.
              </p>
            </div>
          </div>
        </details>
      </main>

      {/* SMS Modal Dialog */}
      {smsModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200">
            <div className="flex justify-between items-center border-b border-slate-100 pb-2">
              <h3 className="text-base font-bold text-slate-900">SMS sent</h3>
              <button onClick={() => setSmsModal(null)} className="text-slate-400 hover:text-slate-600" aria-label="Close">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-slate-50 border border-slate-200 p-3 rounded-xl text-xs text-slate-800 space-y-1">
              <div className="text-slate-400">Mobile: {smsModal.mobile || "not available"}</div>
              <p className="text-sm text-slate-900">{smsModal.message}</p>
            </div>
            <button
              onClick={() => setSmsModal(null)}
              className="w-full bg-slate-900 text-white text-xs font-bold py-2.5 rounded-lg"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <FloatingVoiceCopilot />

      <GovFooter label="Farmer dashboard" />
    </div>
  );
}

function StepHeading({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="shrink-0 w-7 h-7 rounded-full bg-[#15803d] text-white text-xs font-bold grid place-items-center mt-0.5">
        {n}
      </span>
      <div>
        <h2 className="text-base font-bold text-slate-900 leading-tight">{title}</h2>
        <p className="text-xs text-slate-500 mt-0.5">{hint}</p>
      </div>
    </div>
  );
}

function AnswerCard({
  icon,
  question,
  answer,
  detail,
  tone,
}: {
  icon: React.ReactNode;
  question: string;
  answer: string;
  detail: string;
  tone: AnswerTone;
}) {
  const t = TONE_STYLES[tone];
  return (
    <div className={`rounded-2xl border p-4 ${t.card}`}>
      <div className={`inline-flex items-center justify-center w-9 h-9 rounded-full ${t.pill}`}>{icon}</div>
      <p className="mt-3 text-xs font-semibold text-slate-500">{question}</p>
      <p className={`mt-0.5 text-lg font-extrabold leading-tight ${t.text}`}>{answer}</p>
      <p className="mt-1 text-xs text-slate-500 leading-snug">{detail}</p>
    </div>
  );
}
