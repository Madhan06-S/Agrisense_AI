"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  AlertCircle,
  Loader2,
  CloudRain,
  Thermometer,
  Wind,
  Droplets,
  Camera,
  Satellite,
  ChevronDown,
  ShieldCheck,
  MapPin,
  CalendarDays,
  IndianRupee,
} from "lucide-react";
import Link from "next/link";
import EvidencePanel from "@/components/EvidencePanel";
import VerificationTrailCard from "@/components/VerificationTrailCard";

interface ClaimDetail {
  id: number;
  farmer_name: string;
  farm_name: string;
  claim_type: string;
  description: string;
  status: string;
  submitted_at: string;
  officer_remarks: string | null;
  ai_damage_score: number | null;
  payout_amount?: number | null;
  images: any[];
  satellite_image?: string | null;
  ndvi_mean?: number | null;
  ndvi_acquisition_date?: string | null;
  ndvi_scene_id?: string | null;
  gee_status?: string | null;
  farm_id?: number;
  ai_evidence?: any;
  weather?: {
    rainfall_48h: number | null;
    temperature: number | null;
    wind_speed: number | null;
    humidity: number | null;
    source: string | null;
    status: string | null;
  } | null;
}

interface Assessment {
  satellite_score: number;
  image_score: number;
  weather_score: number;
  combined_score: number;
  confidence: number;
  explanation_json?: any;
}

interface Decision {
  light: "green" | "yellow" | "red";
  score: number;
  confidence: number;
  message: string;
  basis?: string;
  p_no_damage?: number;
  p_moderate?: number;
  p_severe?: number;
  ai_evidence?: any;
  breakdown?: Record<string, number | null>;
}

const STATUS_PLAIN: Record<string, { text: string; cls: string }> = {
  submitted: { text: "Waiting for review", cls: "bg-info-soft text-info border-info/25" },
  under_review: { text: "You are reviewing", cls: "bg-warning-soft text-warning border-warning/25" },
  field_visit_required: { text: "Field visit needed", cls: "bg-warning-soft text-warning border-warning/25" },
  pending_evidence: { text: "Waiting for photos", cls: "bg-warning-soft text-warning border-warning/25" },
  approved: { text: "Approved", cls: "bg-ok-soft text-ok border-ok/25" },
  payout_processed: { text: "Paid to farmer", cls: "bg-ok-soft text-ok border-ok/25" },
  rejected: { text: "Rejected", cls: "bg-problem-soft text-problem border-problem/25" },
};

function dataQualityLabel(provenance?: string) {
  if (provenance === "live") return "All readings live";
  if (provenance === "archive") return "Using older data";
  if (provenance === "unavailable") return "No data";
  if (provenance) return "Some data missing";
  return "Not recorded";
}

/** What the officer should do, in one plain sentence, based on the traffic light. */
function verdictCopy(light?: "green" | "yellow" | "red") {
  if (light === "green") {
    return {
      title: "No damage found",
      body: "The satellite and weather readings look normal. Check the photos, then reject and close the claim. No money is paid.",
      action: "Reject this claim",
      tone: "emerald" as const,
    };
  }
  if (light === "red") {
    return {
      title: "Damage looks likely",
      body: "Several readings agree that the crop is damaged. Check the photos, then approve the claim and pay the farmer.",
      action: "Approve this claim",
      tone: "red" as const,
    };
  }
  if (light === "yellow") {
    return {
      title: "Not clear — visit the field",
      body: "The readings are mixed or some are missing. Visit the field or ask the farmer for fresh photos, then decide.",
      action: "Visit or ask for photos",
      tone: "amber" as const,
    };
  }
  return {
    title: "AI check did not load",
    body: "The automated recommendation is not available. Read the evidence below and decide yourself.",
    action: "Decide from evidence",
    tone: "slate" as const,
  };
}

const TONE = {
  emerald: {
    wrap: "bg-surface border-ok/30 shadow-xs",
    title: "text-ok",
    body: "text-text/90",
    badge: "bg-ok text-white",
  },
  amber: {
    wrap: "bg-surface border-warning/30 shadow-xs",
    title: "text-warning",
    body: "text-text/90",
    badge: "bg-warning text-white",
  },
  red: {
    wrap: "bg-surface border-problem/30 shadow-xs",
    title: "text-problem",
    body: "text-text/90",
    badge: "bg-problem text-white",
  },
  slate: {
    wrap: "bg-surface border-line shadow-xs",
    title: "text-text",
    body: "text-muted",
    badge: "bg-surface-3 text-text",
  },
};

export default function OfficerClaimDetail() {
  const params = useParams();
  const claimId = params.id as string;

  const [claim, setClaim] = useState<ClaimDetail | null>(null);
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [decisionUnavailable, setDecisionUnavailable] = useState(false);

  const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

  useEffect(() => {
    if (claimId) fetchClaimData();
  }, [claimId]);

  async function fetchClaimData() {
    setLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;

      let claimData: ClaimDetail | null = null;
      try {
        const claimRes = await fetch(`${API_BASE}/api/v1/claims/${claimId}`, { headers });
        if (claimRes.ok) {
          claimData = await claimRes.json();
        }
      } catch (err) {
        console.warn("Backend claim fetch error:", err);
      }

      try {
        localStorage.removeItem("agrisense_cached_claims");
      } catch {}

      if (!claimData) {
        throw new Error("Claim not found");
      }

      setClaim(claimData);

      try {
        const assessRes = await fetch(`${API_BASE}/api/v1/ml/analyze/${claimId}/result`, { headers });
        if (assessRes.ok) {
          setAssessment(await assessRes.json());
        }
      } catch (e) {}

      // A failure shows no decision at all rather than a fabricated verdict.
      setDecision(null);
      setDecisionUnavailable(false);
      try {
        const decisionRes = await fetch(`${API_BASE}/api/v1/decision/evaluate/${claimId}`, {
          method: "POST",
          headers,
        });
        if (decisionRes.ok) {
          setDecision(await decisionRes.json());
        } else {
          setDecisionUnavailable(true);
        }
      } catch (e) {
        setDecisionUnavailable(true);
      }
    } catch (e: any) {
      setError(e.message || "Failed to load claim data");
    } finally {
      setLoading(false);
    }
  }

  async function handleDecision(action: "approve" | "reject") {
    setActionLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_BASE}/api/v1/officer/claims/${claimId}/decision`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action,
          remarks:
            action === "approve"
              ? "Approved after AI verification and evidence review"
              : "Rejected due to insufficient damage evidence",
        }),
      });

      if (res.status === 401) {
        localStorage.clear();
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Action failed");
      }

      await fetchClaimData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleRequestEvidence() {
    setActionLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_BASE}/api/v1/officer/claims/${claimId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: "request_evidence",
          remarks: "Requested fresh verified geotagged photos from farmer.",
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Action failed");
      }
      await fetchClaimData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handlePayout() {
    setActionLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_BASE}/api/v1/officer/claims/${claimId}/payout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.status === 401) {
        localStorage.clear();
        window.location.href = "/login";
        return;
      }

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to process payout");
      }

      await fetchClaimData();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[55vh] items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  if (!claim) return <div className="py-12 text-center text-sm text-muted">Claim not found</div>;

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const evidence = claim.ai_evidence || decision?.ai_evidence;
  const copy = verdictCopy(decision?.light);
  const tone = TONE[copy.tone];
  const statusInfo = STATUS_PLAIN[claim.status] || {
    text: claim.status,
    cls: "bg-surface-2 text-text border-line",
  };

  const verifiedPhotos = (claim.images || []).filter((img: any) =>
    typeof img === "object" ? img.verified : true
  );
  const hasVerifiedPhotos = verifiedPhotos.length > 0;
  const pendingDecision = !["approved", "payout_processed", "rejected"].includes(claim.status);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/dashboard/officer/claims"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-text"
            aria-label="Back to claims"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-[-0.02em] text-text sm:text-2xl">
              <span className="font-mono text-primary">#CLM-{claimId}</span> ·{" "}
              {claim.claim_type ? claim.claim_type.charAt(0).toUpperCase() + claim.claim_type.slice(1) : "Crop"} damage
            </h1>
            <p className="truncate text-[13px] text-muted">
              {claim.farmer_name} · {claim.farm_name}
            </p>
          </div>
        </div>
        <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${statusInfo.cls}`}>{statusInfo.text}</span>
      </div>

      <div className="space-y-5">
        {/* 1. THE ANSWER — everything an officer needs at a glance */}
        <section className={`rounded-2xl border p-5 sm:p-6 ${tone.wrap}`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex shrink-0 items-center gap-3 sm:flex-col">
              <TrafficLight active={decision?.light} />
              <span className={`hidden rounded-full px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex ${tone.badge}`}>
                {decision?.light === "red" ? "Damage" : decision?.light === "green" ? "No damage" : decision?.light === "yellow" ? "Unclear" : "Pending"}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-muted">AI assessment</p>
              <h2 className={`mt-0.5 text-xl font-semibold tracking-tight sm:text-2xl ${tone.title}`}>{copy.title}</h2>
              <p className={`mt-1.5 text-sm leading-relaxed ${tone.body}`}>{copy.body}</p>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                {decision && (
                  <>
                    <MiniStat label="Damage score" value={`${decision.score}/100`} />
                    <MiniStat
                      label="Confidence"
                      value={decision.confidence != null ? `${Math.round(decision.confidence * 100)}%` : "Not recorded"}
                    />
                  </>
                )}
                <MiniStat label="Data quality" value={dataQualityLabel(evidence?.provenance_overall)} />
              </div>

              <p className="mt-3 text-xs font-medium text-muted">
                Suggested action: <span className={`font-semibold ${tone.title}`}>{copy.action}</span>
              </p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
          {/* Left: reading order, numbered */}
          <div className="space-y-5 lg:col-span-2">
            <section className="space-y-2.5">
              <SectionHead n={1} title="What the satellites and weather measured" hint="Each card is one reading. Green means normal." />
              <EvidencePanel evidence={evidence} />
            </section>

            <section className="space-y-2.5">
              <SectionHead n={2} title="Photos from the farmer" hint="Check the crop damage and whether the photo looks genuine." />
              <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-text">
                    <Camera className="h-4 w-4 text-primary" />
                    {claim.images.length} photo{claim.images.length === 1 ? "" : "s"} sent
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      hasVerifiedPhotos
                        ? "border-ok/25 bg-ok-soft text-ok"
                        : "border-warning/25 bg-warning-soft text-warning"
                    }`}
                  >
                    {verifiedPhotos.length} checked and genuine
                  </span>
                </div>

                {claim.images.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-line-strong bg-surface-2/60 py-8 text-center">
                    <p className="text-sm font-semibold text-text">No photos sent yet</p>
                    <p className="mt-1 text-xs text-muted">Ask the farmer for photos before deciding.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {claim.images.map((imgItem: any, idx: number) => {
                      const imgUrl = typeof imgItem === "string" ? imgItem : imgItem.url || imgItem.image_url;
                      const isVerified = typeof imgItem === "object" ? imgItem.verified : true;
                      const flags = typeof imgItem === "object" ? imgItem.authenticity_flags || [] : [];
                      const capturedAt = typeof imgItem === "object" ? imgItem.captured_at : null;
                      const lat = typeof imgItem === "object" ? imgItem.latitude : null;
                      const lng = typeof imgItem === "object" ? imgItem.longitude : null;

                      return (
                        <div key={idx} className="space-y-2 rounded-xl border border-line bg-surface-2/50 p-2.5">
                          <div className="aspect-video overflow-hidden rounded-lg bg-surface-3">
                            <img
                              src={imgUrl?.startsWith("http") ? imgUrl : `${backendUrl}${imgUrl}`}
                              alt={`Farmer photo ${idx + 1}`}
                              className="h-full w-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                              }}
                            />
                          </div>

                          {isVerified ? (
                            <div className="flex items-center gap-1.5 rounded-lg border border-ok/25 bg-ok-soft px-2.5 py-1 text-[11px] font-semibold text-ok">
                              <CheckCircle className="h-3.5 w-3.5" />
                              <span>Genuine photo with location</span>
                            </div>
                          ) : flags.length === 0 ? (
                            <div className="flex items-center gap-1.5 rounded-lg border border-warning/25 bg-warning-soft px-2.5 py-1 text-[11px] text-warning">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" /> Not verified
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {flags.map((flag: string, fIdx: number) => (
                                <div
                                  key={fIdx}
                                  className="flex items-center gap-1.5 rounded-lg border border-warning/25 bg-warning-soft px-2.5 py-1 text-[11px] text-warning"
                                >
                                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                                  <span>
                                    {flag === "no_location_data" && "No location data"}
                                    {flag === "stale_photo" && "Photo older than 48 hours"}
                                    {flag === "duplicate_photo" && "Same photo used before"}
                                    {flag === "location_mismatch" && "Photo taken far from the farm"}
                                    {flag === "possible_screenshot" && "Looks like a screenshot"}
                                    {![
                                      "no_location_data",
                                      "stale_photo",
                                      "duplicate_photo",
                                      "location_mismatch",
                                      "possible_screenshot",
                                    ].includes(flag) && flag}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {(capturedAt || (lat && lng)) && (
                            <div className="flex flex-wrap justify-between gap-1 border-t border-line pt-1.5 font-mono text-[10.5px] text-muted">
                              {capturedAt && <span>Taken {new Date(capturedAt).toLocaleDateString()}</span>}
                              {lat && lng && <span>GPS {lat.toFixed(3)}, {lng.toFixed(3)}</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-line pt-3">
                  <label className="cursor-pointer rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-text transition-colors hover:bg-surface-2">
                    + Add my field photo
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={async (e) => {
                        const files = e.target.files;
                        if (!files || files.length === 0) return;
                        const token = localStorage.getItem("access_token");
                        const formData = new FormData();
                        formData.append("files", files[0]);
                        formData.append("uploaded_by_role", "officer");
                        try {
                          await fetch(`${API_BASE}/api/v1/claims/${claimId}/images`, {
                            method: "POST",
                            headers: { Authorization: `Bearer ${token}` },
                            body: formData,
                          });
                          await fetchClaimData();
                        } catch (err) {
                          console.error("Officer image upload failed:", err);
                        }
                      }}
                    />
                  </label>
                  <span className="font-mono text-[11.5px] text-muted">
                    Photo check: {assessment?.image_score != null ? `${assessment.image_score}/100` : "not scored"}
                  </span>
                </div>
              </div>
            </section>

            <section className="space-y-2.5">
              <SectionHead n={3} title="What the satellite saw on the map" hint="Green areas are healthy crop. Brown areas are weak crop." />
              <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-text">
                    <Satellite className="h-4 w-4 text-primary" />
                    Crop greenness:{" "}
                    <span className="font-mono font-semibold text-text">
                      {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? claim.ndvi_mean : "no reading"}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11.5px] text-muted">
                      {claim.ndvi_acquisition_date ? `${claim.ndvi_acquisition_date}` : "No date"}
                    </span>
                    <span
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                        claim.ndvi_mean === null || claim.ndvi_mean === undefined
                          ? "border-line bg-surface-2 text-muted"
                          : evidence?.provenance_overall === "live"
                          ? "border-ok/25 bg-ok-soft text-ok"
                          : "border-warning/25 bg-warning-soft text-warning"
                      }`}
                    >
                      {claim.ndvi_mean === null || claim.ndvi_mean === undefined
                        ? "No reading"
                        : evidence?.provenance_overall === "live"
                        ? "Live reading"
                        : "Latest reading"}
                    </span>
                  </div>
                </div>

                <div className="h-52 overflow-hidden rounded-xl border border-line bg-surface-2">
                  {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? (
                    <img
                      src={`${backendUrl}/api/v1/claims/${claimId}/satellite-image`}
                      alt="Satellite crop greenness map"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                      <Satellite className="h-7 w-7 text-muted" />
                      <p className="mt-2 text-sm font-semibold text-text">No satellite picture yet</p>
                      <p className="mt-1 text-xs text-muted">
                        No cloud-free satellite photo covers this farm so far.
                      </p>
                    </div>
                  )}
                </div>

                <p className="text-xs text-muted">
                  {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined
                    ? `Greenness of ${claim.ndvi_mean} on a 0–1 scale. Below 0.35 usually means the crop is damaged.`
                    : "Without a satellite photo, rely on the farmer's photos and the field visit."}
                </p>
              </div>
            </section>

            <section className="space-y-2.5">
              <SectionHead n={4} title="Weather at the farm" hint="Readings from the last 2 days." />
              <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <WeatherStat
                    icon={<CloudRain className="h-4 w-4" />}
                    label="Rain"
                    value={claim.weather?.rainfall_48h != null ? `${claim.weather.rainfall_48h} mm` : "—"}
                  />
                  <WeatherStat
                    icon={<Thermometer className="h-4 w-4" />}
                    label="Temperature"
                    value={claim.weather?.temperature != null ? `${claim.weather.temperature} °C` : "—"}
                  />
                  <WeatherStat
                    icon={<Wind className="h-4 w-4" />}
                    label="Wind"
                    value={claim.weather?.wind_speed != null ? `${claim.weather.wind_speed} km/h` : "—"}
                  />
                  <WeatherStat
                    icon={<Droplets className="h-4 w-4" />}
                    label="Humidity"
                    value={claim.weather?.humidity != null ? `${claim.weather.humidity}%` : "—"}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    {claim.weather?.status === "live" ? "Live weather reading" : "Weather reading not available"} ·{" "}
                    {claim.weather?.source || "no source"}
                  </span>
                  <span className="font-mono">Weather check: {assessment?.weather_score != null ? `${assessment.weather_score}/100` : "not scored"}</span>
                </div>
              </div>
            </section>

            <section className="space-y-2.5">
              <SectionHead n={5} title="What the farmer reported" hint="Their own words." />
              <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
                <p className="text-sm leading-relaxed text-text/90">{claim.description}</p>

                {claim.officer_remarks && (
                  <p className="rounded-xl border border-line bg-surface-2/60 p-3 text-xs text-muted">
                    <strong className="text-text">Your earlier note:</strong> {claim.officer_remarks}
                  </p>
                )}

                {decision && (
                  <details className="group border-t border-line pt-3">
                    <summary className="flex cursor-pointer list-none items-center gap-1.5 text-xs font-semibold text-muted hover:text-text">
                      <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
                      Show technical model details (for records)
                    </summary>
                    <div className="mt-3 space-y-4">
                      <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
                        <TechStat label="Damage score" value={`${decision.score}/100`} />
                        <TechStat
                          label="Confidence"
                          value={decision.confidence != null ? `${Math.round(decision.confidence * 100)}%` : "—"}
                        />
                        <TechStat label="Model basis" value={decision.basis || "not recorded"} />
                      </div>

                      {decision.p_no_damage != null && decision.p_moderate != null && decision.p_severe != null && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-medium text-muted">Model probability</p>
                          <ProbBar label="No damage" value={decision.p_no_damage} cls="bg-ok" />
                          <ProbBar label="Some damage" value={decision.p_moderate} cls="bg-warning" />
                          <ProbBar label="Severe damage" value={decision.p_severe} cls="bg-problem" />
                        </div>
                      )}

                      {assessment && (
                        <div className="grid grid-cols-3 gap-3 text-xs">
                          <TechStat label="Satellite score" value={`${assessment.satellite_score ?? "—"}/100`} />
                          <TechStat label="Photo score" value={`${assessment.image_score ?? "—"}/100`} />
                          <TechStat label="Weather score" value={`${assessment.weather_score ?? "—"}/100`} />
                        </div>
                      )}

                      {evidence?.signals && (
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-muted">Raw signal readings</p>
                          {Object.entries(evidence.signals).map(([key, sig]: [string, any]) => (
                            <div key={key} className="border-b border-line pb-1.5 text-[11.5px] text-muted">
                              <span className="font-semibold text-text">{sig.name}</span>
                              {" · "}
                              <span className="font-mono">
                                {sig.value ?? "no value"} {sig.unit} · {sig.provenance} · {Math.round((sig.confidence ?? 0) * 100)}%
                              </span>{" "}
                              · {sig.reason}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </details>
                )}
              </div>
            </section>
          </div>

          {/* Right: the decision */}
          <aside className="space-y-4 self-start lg:sticky lg:top-20">
            <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
              <div>
                <p className="font-mono text-[11px] font-medium text-muted">Step 6</p>
                <h3 className="text-base font-semibold text-text">Your decision</h3>
                <p className="mt-0.5 text-xs text-muted">Pick one. Your name and time are saved with the claim.</p>
              </div>

              {error && <div className="rounded-lg border border-problem/25 bg-problem-soft p-2.5 text-xs text-problem">{error}</div>}

              {claim.status === "approved" ? (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-2 rounded-xl border border-ok/25 bg-ok-soft p-3 text-xs text-ok">
                    <CheckCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>The claim is approved. Pay the farmer to finish.</span>
                  </div>
                  <button
                    onClick={handlePayout}
                    disabled={actionLoading}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-semibold text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-50"
                  >
                    {actionLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <IndianRupee className="h-4 w-4" />}
                    Pay the farmer
                  </button>
                </div>
              ) : claim.status === "payout_processed" ? (
                <div className="rounded-xl border border-ok/25 bg-ok-soft p-3 text-xs text-ok">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle className="h-4 w-4" />
                    Paid to farmer
                  </div>
                  <p className="mt-1 font-mono">
                    {claim.payout_amount != null
                      ? `₹${claim.payout_amount.toLocaleString()} marked for payment.`
                      : "Payout amount not recorded."}
                  </p>
                </div>
              ) : claim.status === "rejected" ? (
                <div className="rounded-xl border border-problem/25 bg-problem-soft p-3 text-xs text-problem">
                  <div className="flex items-center gap-2 font-semibold">
                    <XCircle className="h-4 w-4" />
                    Claim rejected
                  </div>
                  {claim.officer_remarks && <p className="mt-1">{claim.officer_remarks}</p>}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {!hasVerifiedPhotos && (
                    <div className="flex items-start gap-1.5 rounded-xl border border-warning/30 bg-warning-soft p-2.5 text-[11.5px] text-warning">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>No genuine farmer photo yet. Approve and reject stay locked — ask for a photo first.</span>
                    </div>
                  )}

                  <button
                    onClick={() => handleDecision("approve")}
                    disabled={actionLoading || !hasVerifiedPhotos}
                    className="flex w-full items-center gap-3 rounded-xl bg-primary px-4 py-3 text-left text-on-primary transition-colors hover:bg-primary-strong disabled:opacity-40"
                  >
                    {actionLoading ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <CheckCircle className="h-5 w-5 shrink-0" />}
                    <span>
                      <span className="block text-sm font-semibold">Approve and pay</span>
                      <span className="block text-[11px] text-on-primary/80">Damage is real — the farmer gets money</span>
                    </span>
                  </button>

                  <button
                    onClick={() => handleDecision("reject")}
                    disabled={actionLoading || !hasVerifiedPhotos}
                    className="flex w-full items-center gap-3 rounded-xl border border-problem/35 bg-surface px-4 py-3 text-left text-problem transition-colors hover:bg-problem-soft disabled:opacity-40"
                  >
                    <XCircle className="h-5 w-5 shrink-0" />
                    <span>
                      <span className="block text-sm font-semibold">Reject claim</span>
                      <span className="block text-[11px] text-problem/85">No real damage — no payment</span>
                    </span>
                  </button>

                  <button
                    onClick={handleRequestEvidence}
                    disabled={actionLoading}
                    className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left text-text transition-colors hover:bg-surface-2 disabled:opacity-50"
                  >
                    <Camera className="h-5 w-5 shrink-0 text-warning" />
                    <span>
                      <span className="block text-sm font-semibold">Ask for fresh photos</span>
                      <span className="block text-[11px] text-muted">Sends the claim back to the farmer</span>
                    </span>
                  </button>

                  {pendingDecision && !decision && decisionUnavailable && (
                    <p className="pt-1 text-[11px] text-muted">
                      The automated recommendation could not be loaded. Decide from the evidence above.
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="space-y-3 rounded-xl border border-line bg-surface p-5">
              <h3 className="text-sm font-semibold text-text">Claim details</h3>
              <InfoRow icon={<ShieldCheck className="h-3.5 w-3.5" />} label="Farmer" value={claim.farmer_name} />
              <InfoRow icon={<MapPin className="h-3.5 h-3.5" />} label="Farm" value={claim.farm_name} />
              <InfoRow
                icon={<AlertCircle className="h-3.5 w-3.5" />}
                label="Damage type"
                value={claim.claim_type ? claim.claim_type.charAt(0).toUpperCase() + claim.claim_type.slice(1) : "—"}
              />
              <InfoRow
                icon={<CalendarDays className="h-3.5 w-3.5" />}
                label="Filed on"
                value={claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString() : "—"}
              />
              {claim.payout_amount != null && (
                <InfoRow
                  icon={<IndianRupee className="h-3.5 w-3.5" />}
                  label="Payout"
                  value={`₹${claim.payout_amount.toLocaleString()}`}
                />
              )}
            </section>

            <VerificationTrailCard
              claimId={Number(claimId)}
              claimStatus={claim.status}
              payoutAmount={claim.payout_amount ?? undefined}
              isOfficer={true}
              onPayoutProcessed={fetchClaimData}
            />
          </aside>
        </div>
      </div>
    </div>
  );
}

function SectionHead({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 px-0.5">
      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md bg-primary font-mono text-xs font-semibold text-on-primary">
        {n}
      </span>
      <div>
        <h2 className="text-[15px] font-semibold leading-tight text-text">{title}</h2>
        <p className="mt-0.5 text-xs text-muted">{hint}</p>
      </div>
    </div>
  );
}

/** Three-dot traffic light; the active dot is the AI verdict. */
function TrafficLight({ active }: { active?: "green" | "yellow" | "red" }) {
  const dots: { key: "red" | "yellow" | "green"; cls: string }[] = [
    { key: "red", cls: "bg-[#dc2626] ring-3 ring-[#dc2626]/20" },
    { key: "yellow", cls: "bg-[#eab308] ring-3 ring-[#eab308]/20" },
    { key: "green", cls: "bg-[#16a34a] ring-3 ring-[#16a34a]/20" },
  ];
  return (
    <div className="flex gap-2 rounded-full border border-line bg-surface-2 p-2.5 sm:flex-col sm:rounded-xl">
      {dots.map((d) => (
        <span
          key={d.key}
          className={`h-3.5 w-3.5 rounded-full transition-all ${
            active === d.key ? d.cls : "bg-surface-3"
          }`}
        />
      ))}
    </div>
  );
}

function MiniStat({ label, value, capitalize }: { label: string; value: string; capitalize?: boolean }) {
  return (
    <div className="rounded-lg border border-line bg-surface-2/60 px-3 py-1.5">
      <span className="block text-[11px] font-medium text-muted">{label}</span>
      <span className={`block font-mono text-sm font-semibold leading-tight text-text ${capitalize ? "capitalize" : ""}`}>
        {value}
      </span>
    </div>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="inline-flex shrink-0 items-center gap-1.5 text-xs text-muted">
        {icon}
        {label}
      </span>
      <span className="max-w-[60%] text-right text-xs font-semibold text-text">{value}</span>
    </div>
  );
}

function WeatherStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2/55 p-3">
      <div className="flex items-center gap-1.5 text-xs font-medium text-muted">
        {icon}
        {label}
      </div>
      <p className="mt-1 font-mono text-base font-semibold tabular-nums text-text">{value}</p>
    </div>
  );
}

function TechStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface-2/55 p-2.5">
      <span className="block text-[11px] font-medium text-muted">{label}</span>
      <span className="mt-0.5 block font-mono text-sm font-semibold capitalize text-text">{value}</span>
    </div>
  );
}

function ProbBar({ label, value, cls }: { label: string; value: number; cls: string }) {
  const pct = Math.min(100, Math.max(0, value * 100));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className="text-muted">{label}</span>
        <span className="font-mono font-semibold tabular-nums text-text">{pct.toFixed(1)}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className={`h-full rounded-full ${cls}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
