"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Cloud,
  Droplets,
  MapPin,
  ShieldCheck,
  ShieldQuestion,
  Sprout,
} from "lucide-react";
import FloatingVoiceCopilot from "@/components/FloatingVoiceCopilot";
import { FarmerShell } from "@/components/farmer/FarmerShell";
import { useLanguage } from "@/components/i18n-provider";
import { apiFetch } from "@/lib/api";
import { ButtonLink } from "@/components/ds/button";
import { Skeleton } from "@/components/ds/skeleton";
import { cn } from "@/lib/utils";

interface FarmItem {
  id: number;
  name: string;
  crop_type?: string;
  area_hectares?: number;
  insurance_policy_number?: string;
}

interface ClaimItem {
  id: number;
  farm_id?: number;
  status: string;
  claim_type?: string;
  submitted_at?: string;
  ai_score?: number | null;
}

interface SatelliteData {
  ndvi?: number;
  acquisition_date?: string;
  source?: string;
}

interface WeatherData {
  rainfall_48h?: number;
  temperature?: number;
}

interface ForecastDay {
  date: string;
  temp_max: number;
  description: string;
  rainfall_mm: number;
}

function claimStatusKey(status: string) {
  switch (status) {
    case "approved":
    case "payout_processed":
    case "paid":
      return "status_approved";
    case "rejected":
      return "status_rejected";
    case "under_review":
    case "field_visit_required":
    case "pending_evidence":
      return "status_under_review";
    default:
      return "status_submitted";
  }
}

function claimTypeKey(type?: string) {
  const t = (type || "").toLowerCase();
  if (t.includes("drought") || t.includes("dry")) return "claim_drought";
  if (t.includes("flood") || t.includes("water")) return "claim_flood";
  if (t.includes("pest") || t.includes("insect")) return "claim_pests";
  if (t.includes("hail")) return "claim_hail";
  if (t.includes("disease")) return "claim_disease";
  return "claim_damage";
}

function formatDate(value?: string, locale = "en-IN") {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(locale, {
    day: "numeric",
    month: "short",
  });
}

export default function FarmerDashboard() {
  const { t, lang } = useLanguage();
  const locale = lang === "hi" ? "hi-IN" : lang === "ta" ? "ta-IN" : "en-IN";

  const [userName, setUserName] = useState("Farmer");
  const [greeting, setGreeting] = useState("");
  const [claims, setClaims] = useState<ClaimItem[]>([]);
  const [farms, setFarms] = useState<FarmItem[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [satelliteData, setSatelliteData] = useState<SatelliteData | null>(null);
  const [weatherData, setWeatherData] = useState<WeatherData | null>(null);
  const [forecast, setForecast] = useState<ForecastDay[]>([]);
  const [recommendation, setRecommendation] = useState("");
  const [adviceLimited, setAdviceLimited] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    const hour = new Date().getHours();
    setGreeting(
      hour < 5 || hour >= 17
        ? "greeting_evening"
        : hour < 12
        ? "greeting_morning"
        : "greeting_afternoon"
    );
  }, []);

  useEffect(() => {
    const name = localStorage.getItem("user_name") || "Farmer";
    setUserName(name);
    fetchInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function fetchInitialData() {
    setLoading(true);
    setLoadError(null);
    try {
      let farmsList: FarmItem[] = [];
      try {
        const farmsRes = await apiFetch("/farms");
        const farmsJson = await farmsRes.json();
        if (Array.isArray(farmsJson)) farmsList = farmsJson;
      } catch (err) {
        console.warn("Backend farms fetch failed:", err);
      }
      setFarms(farmsList);

      let claimsList: ClaimItem[] = [];
      try {
        const claimsRes = await apiFetch("/claims");
        const claimsJson = await claimsRes.json();
        if (Array.isArray(claimsJson)) claimsList = claimsList.concat(claimsJson);
      } catch {
        /* claims are optional on first load */
      }
      setClaims(claimsList);

      if (farmsList.length > 0) {
        const firstFarmId = farmsList[0].id;
        setSelectedFarmId(firstFarmId);
        // Telemetry and advice hydrate after the page paints; never hold the hero on the LLM call.
        void fetchFarmRiskSummary(firstFarmId);
      } else {
        setSelectedFarmId(null);
      }
    } catch (e) {
      console.error("Dashboard load error:", e);
      setLoadError("load_error");
    } finally {
      setLoading(false);
    }
  }

  async function fetchFarmRiskSummary(farmId: number) {
    try {
      try {
        const telemRes = await apiFetch(`/farms/${farmId}/telemetry`);
        if (telemRes.ok) {
          const telemData = await telemRes.json();
          const sat = telemData?.satellite;
          const weather = telemData?.weather;
          setSatelliteData({
            ndvi: sat?.ndvi ?? undefined,
            acquisition_date: sat?.acquisition_date ?? undefined,
            source: sat?.source ?? undefined,
          });
          setWeatherData({
            rainfall_48h: weather?.rainfall_48h ?? undefined,
            temperature: weather?.temperature ?? undefined,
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
        // The daily limit is a system notice, not farm advice: never show it as advice.
        const limited =
          adviseData?.is_rate_limited === true || adviseData?.source === "RATE_LIMITED";
        setAdviceLimited(limited);
        const topAdvice = limited ? "" : adviseData?.advisories?.[0]?.english;
        setRecommendation(topAdvice || "");
      } catch {
        setRecommendation("");
      }
    } catch (err) {
      console.error("Farm risk summary error:", err);
    }
  }

  // Area forecast for the selected farm, using the existing claim weather endpoint.
  useEffect(() => {
    let cancelled = false;
    if (!claims.length) {
      setForecast([]);
      return;
    }
    const claimId = claims[0]?.id;
    if (!claimId) return;
    (async () => {
      try {
        const res = await apiFetch(`/claims/${claimId}/weather`);
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.forecast)) {
          setForecast(data.forecast.slice(0, 5));
        }
      } catch {
        /* forecast is optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [claims]);

  const selectedFarmObj: FarmItem =
    farms.find((f) => f.id === selectedFarmId) ||
    farms[0] || {
      id: 0,
      name: "This farm",
      crop_type: "",
      insurance_policy_number: "",
    };

  const ndviVal =
    typeof satelliteData?.ndvi === "number" && Number.isFinite(satelliteData.ndvi)
      ? satelliteData.ndvi
      : null;
  const rainVal =
    typeof weatherData?.rainfall_48h === "number" && Number.isFinite(weatherData.rainfall_48h)
      ? weatherData.rainfall_48h
      : null;

  // Poll briefly if a newly registered farm's background satellite check is still finishing
  useEffect(() => {
    if (loading || !selectedFarmId || ndviVal !== null) return;
    let cancelled = false;
    let attempts = 0;
    const timer = window.setInterval(async () => {
      attempts += 1;
      if (cancelled || attempts > 3) {
        window.clearInterval(timer);
        return;
      }
      try {
        const res = await apiFetch(`/farms/${selectedFarmId}/telemetry`);
        if (!res.ok || cancelled) return;
        const data = await res.json();
        const sat = data?.satellite;
        const weather = data?.weather;
        if (typeof sat?.ndvi === "number") {
          setSatelliteData({
            ndvi: sat.ndvi,
            acquisition_date: sat?.acquisition_date ?? undefined,
            source: sat?.source ?? undefined,
          });
          window.clearInterval(timer);
        }
        if (typeof weather?.rainfall_48h === "number") {
          setWeatherData({
            rainfall_48h: weather.rainfall_48h,
            temperature: weather?.temperature ?? undefined,
          });
        }
      } catch {
        /* ignore background poll failure */
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [loading, selectedFarmId, ndviVal]);

  const selectedFarmClaim = claims.find(
    (c) => c.farm_id === selectedFarmObj.id && typeof c.ai_score === "number"
  );

  // Traffic light colour derived strictly from real-time satellite / claim AI score
  const trafficColor: "green" | "yellow" | "red" | null =
    ndviVal !== null
      ? ndviVal >= 0.35
        ? "green"
        : ndviVal >= 0.25
        ? "yellow"
        : "red"
      : typeof selectedFarmClaim?.ai_score === "number"
      ? selectedFarmClaim.ai_score >= 80
        ? "red"
        : selectedFarmClaim.ai_score >= 35
        ? "yellow"
        : "green"
      : null;

  const health =
    ndviVal === null
      ? {
          tone: "neutral",
          labelKey: "status_not_checked",
          titleKey: "crop_unknown_title",
          bodyKey: farms.length === 0 ? "body_add_farm" : "body_need_reading",
        }
      : ndviVal >= 0.35
      ? {
          tone: "success",
          labelKey: "status_healthy",
          titleKey: "crop_healthy_title",
          bodyKey: "body_healthy",
        }
      : ndviVal >= 0.25
      ? {
          tone: "warning",
          labelKey: "status_needs_attention",
          titleKey: "crop_watch_title",
          bodyKey: "body_watch",
        }
      : {
          tone: "danger",
          labelKey: "status_needs_help",
          titleKey: "crop_low_title",
          bodyKey: "body_low",
        };

  const lastReading = formatDate(satelliteData?.acquisition_date, locale);
  const recentClaims = [...claims]
    .sort(
      (a, b) =>
        new Date(b.submitted_at || 0).getTime() - new Date(a.submitted_at || 0).getTime()
    )
    .slice(0, 3);
  const firstName = userName.trim().split(/\s+/)[0] || "Farmer";
  const insured = Boolean(selectedFarmObj.insurance_policy_number);

  const healthColor =
    health.tone === "success"
      ? "text-ok"
      : health.tone === "warning"
      ? "text-warning"
      : health.tone === "danger"
      ? "text-problem"
      : "text-cream";

  const glow =
    health.tone === "success"
      ? "bg-ok/20"
      : health.tone === "warning"
      ? "bg-warning/20"
      : health.tone === "danger"
      ? "bg-problem/20"
      : "bg-white/10";

  return (
    <FarmerShell>
      <div className="space-y-5">
        {loadError ? (
          <div className="flex items-start gap-3 rounded-2xl border border-problem/30 bg-problem-soft p-4 text-sm text-problem">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-semibold">{t("something_wrong")}</p>
              <p className="mt-0.5">{t(loadError)}</p>
            </div>
            <button
              onClick={fetchInitialData}
              className="font-semibold underline underline-offset-2"
            >
              {t("retry")}
            </button>
          </div>
        ) : null}

        <div className="pt-1">
          <h1 className="serif text-[30px] leading-tight text-cream sm:text-[38px]">
            {greeting ? `${t(greeting)}, ${firstName}` : firstName}
          </h1>
          {farms.length > 0 ? (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted">
              <span>
                {selectedFarmObj.name}
                {selectedFarmObj.crop_type ? ` · ${selectedFarmObj.crop_type}` : ""}
                {selectedFarmObj.area_hectares
                  ? ` · ${selectedFarmObj.area_hectares.toFixed(2)} ha`
                  : ""}
              </span>
              {farms.length > 1 ? (
                <select
                  value={selectedFarmId ?? farms[0]?.id}
                  onChange={(e) => {
                    const id = Number(e.target.value);
                    setSelectedFarmId(id);
                    setSatelliteData(null);
                    setWeatherData(null);
                    fetchFarmRiskSummary(id);
                  }}
                  aria-label="Choose farm"
                  className="cursor-pointer rounded-full border border-white/15 bg-black/20 px-3 py-1 text-[13px] font-medium text-cream focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {farms.map((farm) => (
                    <option key={farm.id} value={farm.id} className="bg-surface text-text">
                      {farm.name} · {farm.crop_type}
                    </option>
                  ))}
                </select>
              ) : null}
              <Link
                href="/dashboard/farmer/farms"
                className="font-medium text-primary hover:underline"
              >
                {t("change_farm")}
              </Link>
            </p>
          ) : (
            <p className="mt-2 text-[14px] text-muted">{t("add_farm_start")}</p>
          )}
        </div>

        {loading ? (
          <section className="glass p-6 sm:p-8">
            <div className="space-y-4">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-12 w-64" />
              <Skeleton className="h-4 w-72" />
              <Skeleton className="h-[54px] w-full rounded-full" />
            </div>
          </section>
        ) : (
          <section className="glass relative overflow-hidden p-6 sm:p-8">
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute -left-16 -top-20 h-64 w-64 rounded-full blur-3xl",
                glow
              )}
            />
            <Sprout
              aria-hidden="true"
              strokeWidth={0.7}
              className="pointer-events-none absolute -right-8 -top-6 h-52 w-52 text-white/[0.05]"
            />
            <div className="relative">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[13px] text-muted">{t("tile_crop_health")}</p>
                  <h2 className={cn("serif mt-1 text-[42px] leading-none sm:text-[54px]", healthColor)}>
                    {t(health.labelKey)}
                  </h2>
                  <p className="mt-3 max-w-[46ch] text-[15px] leading-relaxed text-cream/85">
                    {t(health.bodyKey)}
                  </p>
                  <p className="mt-2 text-[12.5px] text-muted">
                    {lastReading ? `${t("last_checked")} ${lastReading}` : t("not_checked_yet")}
                  </p>
                </div>

                {/* Traffic light colour indicator (colour only, no numeric clutter) */}
                <div
                  className="flex shrink-0 flex-col items-center gap-2 rounded-full border border-white/15 bg-[#0a140e]/85 px-2.5 py-3 shadow-inner backdrop-blur-sm"
                  aria-label={
                    trafficColor === "green"
                      ? "Traffic signal: Green"
                      : trafficColor === "yellow"
                      ? "Traffic signal: Yellow"
                      : trafficColor === "red"
                      ? "Traffic signal: Red"
                      : "Traffic signal: Pending"
                  }
                >
                  <span
                    className={cn(
                      "h-4 w-4 rounded-full transition-all duration-300 sm:h-[18px] sm:w-[18px]",
                      trafficColor === "red"
                        ? "bg-[#ef4444] shadow-[0_0_14px_rgba(239,68,68,0.85)] ring-2 ring-[#ef4444]/40"
                        : "bg-[#ef4444]/15 ring-1 ring-white/10"
                    )}
                  />
                  <span
                    className={cn(
                      "h-4 w-4 rounded-full transition-all duration-300 sm:h-[18px] sm:w-[18px]",
                      trafficColor === "yellow"
                        ? "bg-[#facc15] shadow-[0_0_14px_rgba(250,204,21,0.85)] ring-2 ring-[#facc15]/40"
                        : "bg-[#facc15]/15 ring-1 ring-white/10"
                    )}
                  />
                  <span
                    className={cn(
                      "h-4 w-4 rounded-full transition-all duration-300 sm:h-[18px] sm:w-[18px]",
                      trafficColor === "green"
                        ? "bg-[#22c55e] shadow-[0_0_14px_rgba(34,197,94,0.85)] ring-2 ring-[#22c55e]/40"
                        : "bg-[#22c55e]/15 ring-1 ring-white/10"
                    )}
                  />
                </div>
              </div>

              <div className="mt-6">
                <ButtonLink
                  href="/dashboard/farmer/claims/new"
                  variant="primary"
                  size="lg"
                  className="w-full justify-center whitespace-nowrap"
                >
                  <Camera className="h-5 w-5 shrink-0" aria-hidden="true" />
                  {t("report_damage")}
                </ButtonLink>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
                  <Link
                    href="/dashboard/farmer/claims"
                    className="text-[13.5px] text-muted underline-offset-4 transition-colors hover:text-cream hover:underline"
                  >
                    {t("view_claims")}
                  </Link>
                  <button
                    type="button"
                    onClick={() => setShowDetails((v) => !v)}
                    className="text-[13.5px] text-muted underline-offset-4 transition-colors hover:text-cream hover:underline"
                  >
                    {showDetails ? t("hide_details") : t("see_details")}
                  </button>
                </div>
              </div>

              {showDetails ? (
                <p className="mt-4 border-t border-white/10 pt-3 text-[12.5px] text-muted">
                  {ndviVal === null
                    ? t("no_reading_yet")
                    : `${t("greenness_ndvi")} ${ndviVal.toFixed(2)} · ${
                        lastReading ?? t("date_unknown")
                      }`}
                </p>
              ) : null}

              {farms.length === 0 ? (
                <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-2 text-[13px] text-muted">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    {t("add_farm_checks")}
                  </p>
                  <ButtonLink
                    href="/dashboard/farmer/farms"
                    variant="secondary"
                    size="sm"
                    className="shrink-0"
                  >
                    {t("register_farm_cta")}
                  </ButtonLink>
                </div>
              ) : null}
            </div>
          </section>
        )}

        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="glass-deep p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-muted">{t("tile_rain_simple")}</span>
              <Droplets className="h-[18px] w-[18px] text-info" strokeWidth={1.6} aria-hidden="true" />
            </div>
            <p className="serif mt-3 text-[26px] leading-none text-cream sm:text-[30px]">
              {rainVal === null
                ? "—"
                : rainVal > 0
                ? `${rainVal.toFixed(0)} ${t("mm_unit")}`
                : t("no_rain_2days")}
            </p>
            <p className="mt-2 text-[12px] leading-snug text-muted">
              {rainVal === null
                ? t("weather_unavailable")
                : rainVal > 0
                ? t("rain_recorded")
                : t("dry_spell")}
            </p>
          </div>

          <div className="glass-deep p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] text-muted">{t("tile_insurance")}</span>
              {insured ? (
                <ShieldCheck className="h-[18px] w-[18px] text-ok" strokeWidth={1.6} aria-hidden="true" />
              ) : (
                <ShieldQuestion className="h-[18px] w-[18px] text-warning" strokeWidth={1.6} aria-hidden="true" />
              )}
            </div>
            <p className="serif mt-3 truncate text-[26px] leading-none text-cream sm:text-[30px]">
              {insured ? t("insured") : t("not_insured")}
            </p>
            {insured ? (
              <p className="mt-2 truncate text-[12px] text-muted">
                {selectedFarmObj.insurance_policy_number}
              </p>
            ) : (
              <Link
                href="/contact"
                className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline"
              >
                {t("get_insured")}
                <ChevronRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        {forecast.length > 0 ? (
          <p className="flex items-center gap-2 px-1 text-[13px] text-muted">
            <Cloud className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t("today")} {Math.round(forecast[0].temp_max)}°C,{" "}
            {forecast[0].description.toLowerCase()}
            {forecast[0].rainfall_mm > 0
              ? `, ${forecast[0].rainfall_mm.toFixed(0)} ${t("mm_unit")} ${t("rain_word")}`
              : ""}
          </p>
        ) : null}

        {recommendation || adviceLimited ? (
          <section className="glass-deep flex items-start gap-3 p-4">
            <Sprout className="mt-0.5 h-[18px] w-[18px] shrink-0 text-primary" strokeWidth={1.6} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] text-muted">{t("advice_today")}</p>
              <p
                className={`mt-1 text-[14px] leading-relaxed ${
                  recommendation ? "text-cream" : "text-muted"
                }`}
              >
                {recommendation || t("advice_later")}
              </p>
            </div>
            {recommendation ? (
              <Link
                href="/dashboard/farmer/copilot"
                className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
              >
                {t("ask_question")}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </section>
        ) : null}

        {forecast.length > 1 ? (
          <section className="glass-deep p-4">
            <p className="text-[12px] text-muted">{t("next_days")}</p>
            <ul className="mt-3 grid grid-cols-4 gap-2">
              {forecast.slice(1, 5).map((day, i) => {
                const d = new Date(day.date);
                return (
                  <li
                    key={`${day.date}-${i}`}
                    className="rounded-xl border border-white/5 bg-black/15 p-2 text-center"
                  >
                    <p className="text-[11px] text-muted">
                      {d.toLocaleDateString(locale, { weekday: "short" })}
                    </p>
                    <p className="serif mt-1 text-[17px] text-cream">
                      {Math.round(day.temp_max)}°
                    </p>
                    <p
                      className={`mt-0.5 text-[10.5px] ${
                        day.rainfall_mm > 0 ? "text-info" : "text-muted"
                      }`}
                    >
                      {day.rainfall_mm > 0
                        ? `${day.rainfall_mm.toFixed(0)}${t("mm_unit")}`
                        : t("dry")}
                    </p>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        {recentClaims.length > 0 ? (
          <section className="glass-deep overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 p-4">
              <h2 className="serif text-[19px] text-cream">{t("recent_claims")}</h2>
              <Link
                href="/dashboard/farmer/claims"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
              >
                {t("all")}
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
            <ul className="divide-y divide-white/10">
              {recentClaims.map((claim) => {
                const statusKey = claimStatusKey(claim.status);
                const tone =
                  statusKey === "status_approved"
                    ? "success"
                    : statusKey === "status_rejected"
                    ? "danger"
                    : "neutral";
                return (
                  <li key={claim.id}>
                    <Link
                      href={`/dashboard/farmer/claims/${claim.id}`}
                      className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-white/5"
                    >
                      <span
                        className={cn(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-full border",
                          tone === "success"
                            ? "border-ok/30 bg-ok-soft text-ok"
                            : tone === "danger"
                            ? "border-problem/30 bg-problem-soft text-problem"
                            : "border-white/10 bg-white/5 text-muted"
                        )}
                      >
                        {tone === "success" ? (
                          <CheckCircle2 className="h-[17px] w-[17px]" aria-hidden="true" />
                        ) : tone === "danger" ? (
                          <AlertTriangle className="h-[17px] w-[17px]" aria-hidden="true" />
                        ) : (
                          <ClipboardList className="h-[17px] w-[17px]" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-medium text-cream">
                          {t(claimTypeKey(claim.claim_type))}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] text-muted">
                          {formatDate(claim.submitted_at, locale) ?? t("date_not_recorded")}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-2 text-[12px] text-muted">
                        {typeof claim.ai_score === "number" ? (
                          <span
                            aria-hidden="true"
                            className={cn(
                              "h-2.5 w-2.5 shrink-0 rounded-full",
                              claim.ai_score >= 80
                                ? "bg-[#ef4444]"
                                : claim.ai_score >= 35
                                ? "bg-[#facc15]"
                                : "bg-[#22c55e]"
                            )}
                          />
                        ) : null}
                        {t(statusKey)}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>

      <FloatingVoiceCopilot />
    </FarmerShell>
  );
}
