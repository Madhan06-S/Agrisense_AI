"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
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
      : "text-text";

  return (
    <FarmerShell>
      <div className="space-y-6">
        {loadError ? (
          <div className="flex items-start gap-3 rounded-xl border border-problem/25 bg-problem-soft px-4 py-3 text-[13.5px] text-problem">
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

        {/* Editorial top bar */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-3 border-b border-line pb-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div>
            <h1 className="text-[28px] font-semibold tracking-[-0.03em] text-text sm:text-[32px]">
              {greeting ? `${t(greeting)}, ${firstName}` : firstName}
            </h1>
            {farms.length > 0 ? (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-muted">
                <span className="font-medium text-text">{selectedFarmObj.name}</span>
                {selectedFarmObj.crop_type ? (
                  <span className="rounded-md border border-line bg-surface px-2 py-0.5 text-[12px] text-muted">
                    {selectedFarmObj.crop_type}
                  </span>
                ) : null}
                {selectedFarmObj.area_hectares ? (
                  <span className="tabular-nums text-[12.5px]">
                    {selectedFarmObj.area_hectares.toFixed(2)} ha
                  </span>
                ) : null}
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
                    className="cursor-pointer rounded-lg border border-line bg-surface px-2.5 py-1 text-[13px] font-medium text-text transition-colors hover:border-line-strong focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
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
                  className="text-[13px] font-medium text-primary hover:underline"
                >
                  {t("change_farm")}
                </Link>
              </div>
            ) : (
              <p className="mt-1.5 text-[13.5px] text-muted">{t("add_farm_start")}</p>
            )}
          </div>
        </motion.div>

        {/* Asymmetric 12-column bento workspace */}
        <div className="grid items-start gap-5 lg:grid-cols-12">
          {/* Left focal column (7 cols): Crop Health Double-Bezel + Recent Claims */}
          <div className="space-y-5 lg:col-span-7">
            {loading ? (
              <div className="rounded-2xl border border-line/70 bg-[#E7EAE4]/70 p-1.5">
                <div className="rounded-[13px] border border-line bg-surface p-6 space-y-4">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-10 w-56" />
                  <Skeleton className="h-4 w-72" />
                  <Skeleton className="h-11 w-48 rounded-lg" />
                </div>
              </div>
            ) : (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                className="rounded-2xl border border-line/80 bg-[#E7EAE4]/75 p-1.5"
              >
                <div className="rounded-[13px] border border-line bg-surface p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted">
                        <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
                        {t("tile_crop_health")}
                      </span>
                      <h2
                        className={cn(
                          "serif mt-3 text-[34px] leading-[1.06] tracking-[-0.025em] sm:text-[42px]",
                          healthColor
                        )}
                      >
                        {t(health.labelKey)}
                      </h2>
                      <p className="mt-2.5 max-w-[48ch] text-[14px] leading-relaxed text-muted">
                        {t(health.bodyKey)}
                      </p>
                      <p className="mt-2 text-[12px] text-muted">
                        {lastReading ? `${t("last_checked")} ${lastReading}` : t("not_checked_yet")}
                      </p>
                    </div>

                    {/* Machined Traffic Light housing (colour only) */}
                    <div
                      className="flex shrink-0 flex-col items-center gap-2 rounded-xl border border-line bg-[#F4F5F2] p-2.5 shadow-[inset_0_1px_2px_rgba(17,24,20,0.06)]"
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
                          "h-4 w-4 rounded-full transition-all duration-300",
                          trafficColor === "red"
                            ? "bg-[#dc2626] ring-2 ring-[#dc2626]/25"
                            : "border border-line bg-[#E5E8E3]"
                        )}
                      />
                      <span
                        className={cn(
                          "h-4 w-4 rounded-full transition-all duration-300",
                          trafficColor === "yellow"
                            ? "bg-[#eab308] ring-2 ring-[#eab308]/25"
                            : "border border-line bg-[#E5E8E3]"
                        )}
                      />
                      <span
                        className={cn(
                          "h-4 w-4 rounded-full transition-all duration-300",
                          trafficColor === "green"
                            ? "bg-[#16a34a] ring-2 ring-[#16a34a]/25"
                            : "border border-line bg-[#E5E8E3]"
                        )}
                      />
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-line pt-4">
                    <Link
                      href="/dashboard/farmer/claims/new"
                      className="group inline-flex h-10 items-center gap-2.5 rounded-lg bg-primary pl-4 pr-2 text-[13.5px] font-medium text-on-primary transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-primary-strong active:scale-[0.985]"
                    >
                      <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{t("report_damage")}</span>
                      <span className="grid h-6 w-6 place-items-center rounded-md bg-white/15 transition-transform duration-300 group-hover:translate-x-0.5">
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                    </Link>
                    <Link
                      href="/dashboard/farmer/claims"
                      className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-3.5 text-[13px] font-medium text-text transition-all duration-200 hover:bg-surface-2 active:scale-[0.985]"
                    >
                      {t("view_claims")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => setShowDetails((v) => !v)}
                      className="ml-auto text-[12.5px] font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline"
                    >
                      {showDetails ? t("hide_details") : t("see_details")}
                    </button>
                  </div>

                  {showDetails ? (
                    <p className="mt-3 rounded-lg border border-line bg-surface-2/60 px-3.5 py-2.5 text-[12.5px] tabular-nums text-muted">
                      {ndviVal === null
                        ? t("no_reading_yet")
                        : `${t("greenness_ndvi")} ${ndviVal.toFixed(2)} · ${
                            lastReading ?? t("date_unknown")
                          }`}
                    </p>
                  ) : null}

                  {farms.length === 0 ? (
                    <div className="mt-4 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <p className="flex items-start gap-2 text-[13px] text-muted">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        {t("add_farm_checks")}
                      </p>
                      <ButtonLink
                        href="/dashboard/farmer/farms"
                        variant="secondary"
                        size="sm"
                        className="shrink-0 rounded-lg"
                      >
                        {t("register_farm_cta")}
                      </ButtonLink>
                    </div>
                  ) : null}
                </div>
              </motion.section>
            )}

            {recentClaims.length > 0 ? (
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden rounded-xl border border-line bg-surface"
              >
                <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
                  <h2 className="text-[14.5px] font-semibold tracking-tight text-text">
                    {t("recent_claims")}
                  </h2>
                  <Link
                    href="/dashboard/farmer/claims"
                    className="inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                  >
                    {t("all")}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
                <ul className="divide-y divide-line">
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
                          className="group flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-surface-2/60"
                        >
                          <span
                            className={cn(
                              "grid h-8 w-8 shrink-0 place-items-center rounded-lg border",
                              tone === "success"
                                ? "border-ok/25 bg-ok-soft text-ok"
                                : tone === "danger"
                                ? "border-problem/25 bg-problem-soft text-problem"
                                : "border-line bg-surface-2 text-muted"
                            )}
                          >
                            {tone === "success" ? (
                              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                            ) : tone === "danger" ? (
                              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ClipboardList className="h-4 w-4" aria-hidden="true" />
                            )}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13.5px] font-medium text-text group-hover:text-primary">
                              {t(claimTypeKey(claim.claim_type))}
                            </p>
                            <p className="mt-0.5 truncate text-[12px] text-muted">
                              {formatDate(claim.submitted_at, locale) ?? t("date_not_recorded")}
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-2 text-[12px] font-medium text-muted">
                            {typeof claim.ai_score === "number" ? (
                              <span
                                aria-hidden="true"
                                className={cn(
                                  "h-2.5 w-2.5 shrink-0 rounded-full",
                                  claim.ai_score >= 80
                                    ? "bg-[#dc2626]"
                                    : claim.ai_score >= 35
                                    ? "bg-[#eab308]"
                                    : "bg-[#16a34a]"
                                )}
                              />
                            ) : null}
                            {t(statusKey)}
                          </span>
                          <ChevronRight
                            className="h-4 w-4 shrink-0 text-muted transition-transform duration-200 group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </motion.section>
            ) : null}
          </div>

          {/* Right telemetry & guidance column (5 cols) */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="space-y-4 lg:col-span-5"
          >
            {/* Unified Weather & Insurance architectural strip */}
            <section className="overflow-hidden rounded-xl border border-line bg-surface divide-y divide-line">
              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-muted">{t("tile_rain_simple")}</span>
                  <Droplets className="h-4 w-4 text-info" strokeWidth={1.7} aria-hidden="true" />
                </div>
                <p className="mt-2 text-[26px] font-semibold tracking-tight tabular-nums text-text">
                  {rainVal === null
                    ? "—"
                    : rainVal > 0
                    ? `${rainVal.toFixed(0)} ${t("mm_unit")}`
                    : t("no_rain_2days")}
                </p>
                <p className="mt-1 text-[12px] text-muted">
                  {rainVal === null
                    ? t("weather_unavailable")
                    : rainVal > 0
                    ? t("rain_recorded")
                    : t("dry_spell")}
                </p>
                {forecast.length > 0 ? (
                  <p className="mt-3 flex items-center gap-1.5 border-t border-line pt-3 text-[12px] text-muted">
                    <Cloud className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t("today")} {Math.round(forecast[0].temp_max)}°C,{" "}
                    {forecast[0].description.toLowerCase()}
                    {forecast[0].rainfall_mm > 0
                      ? `, ${forecast[0].rainfall_mm.toFixed(0)} ${t("mm_unit")} ${t("rain_word")}`
                      : ""}
                  </p>
                ) : null}
              </div>

              <div className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-muted">{t("tile_insurance")}</span>
                  {insured ? (
                    <ShieldCheck className="h-4 w-4 text-ok" strokeWidth={1.7} aria-hidden="true" />
                  ) : (
                    <ShieldQuestion className="h-4 w-4 text-warning" strokeWidth={1.7} aria-hidden="true" />
                  )}
                </div>
                <p className="mt-2 truncate text-[22px] font-semibold tracking-tight text-text">
                  {insured ? t("insured") : t("not_insured")}
                </p>
                {insured ? (
                  <p className="mt-1 truncate text-[12px] text-muted">
                    {selectedFarmObj.insurance_policy_number}
                  </p>
                ) : (
                  <Link
                    href="/contact"
                    className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                  >
                    {t("get_insured")}
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>

              {forecast.length > 1 ? (
                <div className="bg-surface-2/40 p-4">
                  <p className="text-[11.5px] font-medium text-muted">{t("next_days")}</p>
                  <ul className="mt-2.5 grid grid-cols-4 gap-2">
                    {forecast.slice(1, 5).map((day, i) => {
                      const d = new Date(day.date);
                      return (
                        <li
                          key={`${day.date}-${i}`}
                          className="rounded-lg border border-line bg-surface p-2 text-center"
                        >
                          <p className="text-[11px] font-medium text-muted">
                            {d.toLocaleDateString(locale, { weekday: "short" })}
                          </p>
                          <p className="mt-1 text-[15px] font-semibold tabular-nums text-text">
                            {Math.round(day.temp_max)}°
                          </p>
                          <p
                            className={`mt-0.5 text-[10.5px] ${
                              day.rainfall_mm > 0 ? "font-medium text-info" : "text-muted"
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
                </div>
              ) : null}
            </section>

            {recommendation || adviceLimited ? (
              <section className="rounded-xl border border-line border-l-2 border-l-primary bg-surface p-4.5">
                <div className="flex items-start gap-3">
                  <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-primary" strokeWidth={1.7} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[11.5px] font-medium text-muted">{t("advice_today")}</p>
                    <p
                      className={`mt-1 text-[13.5px] leading-relaxed ${
                        recommendation ? "text-text" : "text-muted"
                      }`}
                    >
                      {recommendation || t("advice_later")}
                    </p>
                    {recommendation ? (
                      <Link
                        href="/dashboard/farmer/copilot"
                        className="mt-2.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-primary hover:underline"
                      >
                        {t("ask_question")}
                        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </section>
            ) : null}
          </motion.div>
        </div>
      </div>

      <FloatingVoiceCopilot />
    </FarmerShell>
  );
}
