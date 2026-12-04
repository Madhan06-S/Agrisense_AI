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
  submitted: { text: "Waiting for review", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  under_review: { text: "You are reviewing", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  field_visit_required: { text: "Field visit needed", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  pending_evidence: { text: "Waiting for photos", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  approved: { text: "Approved", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  payout_processed: { text: "Paid to farmer", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  rejected: { text: "Rejected", cls: "bg-red-50 text-red-700 border-red-200" },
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
    wrap: "bg-gradient-to-br from-emerald-50 to-white border-emerald-200 shadow-lg shadow-emerald-900/5",
    title: "text-emerald-900",
    body: "text-emerald-800",
    badge: "bg-emerald-600 text-white",
  },
  amber: {
    wrap: "bg-gradient-to-br from-amber-50 to-white border-amber-200 shadow-lg shadow-amber-900/5",
    title: "text-amber-900",
    body: "text-amber-800",
    badge: "bg-amber-500 text-white",
  },
  red: {
    wrap: "bg-gradient-to-br from-red-50 to-white border-red-200 shadow-lg shadow-red-900/5",
    title: "text-red-900",
    body: "text-red-800",
    badge: "bg-red-600 text-white",
  },
  slate: {
    wrap: "bg-gradient-to-br from-slate-50 to-white border-slate-200 shadow-lg shadow-slate-900/5",
    title: "text-slate-900",
    body: "text-slate-700",
    badge: "bg-slate-400 text-white",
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

      // Fallback to cached claims if not found on backend
      if (!claimData) {
        const cachedStr = localStorage.getItem("agrisense_cached_claims");
        if (cachedStr) {
          const cachedList = JSON.parse(cachedStr);
          const found = cachedList.find((c: any) => String(c.id) === String(claimId));
          if (found) {
            claimData = {
              id: found.id,
              farmer_name: "Farmer",
              farm_name: "Farm record unavailable",
              claim_type: found.claim_type || "unknown",
              description: found.description || "No description recorded",
              status: found.status || "unknown",
              submitted_at: found.submitted_at || "",
              officer_remarks: found.officer_remarks || null,
              ai_damage_score: found.ai_score ?? null,
              payout_amount: found.payout_amount ?? null,
              images: [],
              ndvi_mean: null,
              gee_status: null,
              farm_id: found.farm_id ?? undefined,
              weather: null,
            };
          }
        }
      }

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
      <div className="min-h-screen bg-[#F5F7F2] flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[#15803d]" />
      </div>
    );
  }

  if (!claim) return <div className="p-8 text-slate-700">Claim not found</div>;

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
  const evidence = claim.ai_evidence || decision?.ai_evidence;
  const copy = verdictCopy(decision?.light);
  const tone = TONE[copy.tone];
  const statusInfo = STATUS_PLAIN[claim.status] || {
    text: claim.status,
    cls: "bg-slate-50 text-slate-700 border-slate-200",
  };

  const verifiedPhotos = (claim.images || []).filter((img: any) =>
    typeof img === "object" ? img.verified : true
  );
  const hasVerifiedPhotos = verifiedPhotos.length > 0;
  const pendingDecision = !["approved", "payout_processed", "rejected"].includes(claim.status);

  return (
    <div className="min-h-screen bg-[#F5F7F2] text-slate-900">
      {/* Header */}
      <header className="bg-white border-b border-[#E4E9DF] sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/dashboard/officer/claims"
              className="w-8 h-8 shrink-0 rounded-full bg-slate-100 hover:bg-slate-200 grid place-items-center"
              aria-label="Back to claims"
            >
              <ArrowLeft className="w-4 h-4 text-slate-700" />
            </Link>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Claim #CLM-{claimId} · {claim.claim_type ? claim.claim_type.charAt(0).toUpperCase() + claim.claim_type.slice(1) : "Crop"} damage
              </h1>
              <p className="text-xs text-slate-500 truncate">
                {claim.farmer_name} · {claim.farm_name}
              </p>
            </div>
          </div>
          <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${statusInfo.cls}`}>{statusInfo.text}</span>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5 space-y-5">
        {/* 1. THE ANSWER — everything an officer needs at a glance */}
        <section className={`rounded-3xl border p-5 sm:p-6 ${tone.wrap}`}>
          <div className="flex flex-col sm:flex-row sm:items-start gap-4">
            <div className="flex sm:flex-col items-center gap-3 shrink-0">
              <TrafficLight active={decision?.light} />
              <span className={`hidden sm:inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${tone.badge}`}>
                {decision?.light === "red" ? "Damage" : decision?.light === "green" ? "No damage" : decision?.light === "yellow" ? "Unclear" : "No result"}
              </span>
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">What the AI says</p>
              <h2 className={`mt-0.5 text-xl sm:text-2xl font-extrabold leading-tight ${tone.title}`}>{copy.title}</h2>
              <p className={`mt-1.5 text-sm leading-relaxed ${tone.body}`}>{copy.body}</p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                {decision && (
                  <>
                    <MiniStat label="Damage score" value={`${decision.score}/100`} />
                    <MiniStat
                      label="How sure"
                      value={decision.confidence != null ? `${Math.round(decision.confidence * 100)}%` : "not recorded"}
                    />
                  </>
                )}
                <MiniStat label="Data quality" value={dataQualityLabel(evidence?.provenance_overall)} />
              </div>

              <p className="mt-3 text-xs font-semibold text-slate-600">
                Suggested action: <span className={tone.title}>{copy.action}</span>
              </p>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Left: reading order, numbered */}
          <div className="lg:col-span-2 space-y-5">
            <section className="space-y-2">
              <SectionHead n={1} title="What the satellites and weather measured" hint="Each card is one reading. Green means it looks normal." />
              <EvidencePanel evidence={evidence} />
            </section>

            <section className="space-y-2">
              <SectionHead n={2} title="Photos from the farmer" hint="Check the crop damage and whether the photo looks genuine." />
              <div className="premium-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Camera className="w-4 h-4 text-[#15803d]" />
                    {claim.images.length} photo{claim.images.length === 1 ? "" : "s"} sent
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                      hasVerifiedPhotos
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {verifiedPhotos.length} checked and genuine
                  </span>
                </div>

                {claim.images.length === 0 ? (
                  <div className="rounded-xl bg-slate-50 border border-dashed border-slate-300 py-8 text-center">
                    <p className="text-sm font-semibold text-slate-700">No photos sent yet</p>
                    <p className="text-xs text-slate-500 mt-1">Ask the farmer for photos before deciding.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {claim.images.map((imgItem: any, idx: number) => {
                      const imgUrl = typeof imgItem === "string" ? imgItem : imgItem.url || imgItem.image_url;
                      const isVerified = typeof imgItem === "object" ? imgItem.verified : true;
                      const flags = typeof imgItem === "object" ? imgItem.authenticity_flags || [] : [];
                      const capturedAt = typeof imgItem === "object" ? imgItem.captured_at : null;
                      const lat = typeof imgItem === "object" ? imgItem.latitude : null;
                      const lng = typeof imgItem === "object" ? imgItem.longitude : null;

                      return (
                        <div key={idx} className="border border-slate-200 rounded-xl p-2 bg-slate-50 space-y-2">
                          <div className="aspect-video rounded-lg overflow-hidden bg-slate-200">
                            <img
                              src={imgUrl?.startsWith("http") ? imgUrl : `${backendUrl}${imgUrl}`}
                              alt={`Farmer photo ${idx + 1}`}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).style.display = "none";
                              }}
                            />
                          </div>

                          {isVerified ? (
                            <div className="bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-1 rounded-lg font-bold text-[11px] flex items-center gap-1">
                              <CheckCircle className="w-3 h-3" />
                              <span>Genuine photo with location</span>
                            </div>
                          ) : flags.length === 0 ? (
                            <div className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-1 rounded-lg text-[11px] flex items-center gap-1">
                              <AlertCircle className="w-3 h-3 shrink-0" /> Not verified
                            </div>
                          ) : (
                            <div className="space-y-1">
                              {flags.map((flag: string, fIdx: number) => (
                                <div
                                  key={fIdx}
                                  className="bg-amber-50 text-amber-800 border border-amber-200 px-2 py-1 rounded-lg text-[11px] flex items-center gap-1"
                                >
                                  <AlertCircle className="w-3 h-3 shrink-0" />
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
                            <div className="text-[10px] text-slate-500 pt-1 border-t border-slate-200 flex flex-wrap justify-between gap-1">
                              {capturedAt && <span>Taken {new Date(capturedAt).toLocaleDateString()}</span>}
                              {lat && lng && <span>GPS {lat.toFixed(3)}, {lng.toFixed(3)}</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <label className="text-xs bg-white border border-slate-300 text-slate-800 px-3 py-1.5 rounded-lg font-bold cursor-pointer hover:bg-slate-50">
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
                  <span className="text-[11px] text-slate-500">
                    Photo check: {assessment?.image_score != null ? `${assessment.image_score}/100` : "not scored"}
                  </span>
                </div>
              </div>
            </section>

            <section className="space-y-2">
              <SectionHead n={3} title="What the satellite saw on the map" hint="Green areas are healthy crop. Brown areas are weak crop." />
              <div className="premium-card p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                    <Satellite className="w-4 h-4 text-[#15803d]" />
                    Crop greenness:{" "}
                    <span className="text-slate-900">
                      {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? claim.ndvi_mean : "no reading"}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500">
                      {claim.ndvi_acquisition_date ? `Photo from ${claim.ndvi_acquisition_date}` : "No date"}
                    </span>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                        claim.ndvi_mean === null || claim.ndvi_mean === undefined
                          ? "bg-slate-100 text-slate-500 border-slate-200"
                          : evidence?.provenance_overall === "live"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-700 border-amber-200"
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

                <div className="h-52 bg-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                  {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? (
                    <img
                      src={`${backendUrl}/api/v1/claims/${claimId}/satellite-image`}
                      alt="Satellite crop greenness map"
                      className="w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  ) : (
                    <div className="h-full flex flex-col items-center justify-center text-center px-6">
                      <Satellite className="w-7 h-7 text-slate-400" />
                      <p className="text-sm font-semibold text-slate-700 mt-2">No satellite picture yet</p>
                      <p className="text-xs text-slate-500 mt-1">
                        No cloud-free satellite photo covers this farm so far.
                      </p>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined
                    ? `Greenness of ${claim.ndvi_mean} on a 0–1 scale. Below 0.35 usually means the crop is damaged.`
                    : "Without a satellite photo, depend on the farmer's photos and the field visit."}
                </p>
              </div>
            </section>

            <section className="space-y-2">
              <SectionHead n={4} title="Weather at the farm" hint="Readings from the last 2 days." />
              <div className="premium-card p-5 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <WeatherStat
                    icon={<CloudRain className="w-4 h-4" />}
                    label="Rain"
                    value={claim.weather?.rainfall_48h != null ? `${claim.weather.rainfall_48h} mm` : "—"}
                  />
                  <WeatherStat
                    icon={<Thermometer className="w-4 h-4" />}
                    label="Temperature"
                    value={claim.weather?.temperature != null ? `${claim.weather.temperature} °C` : "—"}
                  />
                  <WeatherStat
                    icon={<Wind className="w-4 h-4" />}
                    label="Wind"
                    value={claim.weather?.wind_speed != null ? `${claim.weather.wind_speed} km/h` : "—"}
                  />
                  <WeatherStat
                    icon={<Droplets className="w-4 h-4" />}
                    label="Humidity"
                    value={claim.weather?.humidity != null ? `${claim.weather.humidity}%` : "—"}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                  <span>
                    {claim.weather?.status === "live" ? "Live weather reading" : "Weather reading not available"} ·{" "}
                    {claim.weather?.source || "no source"}
                  </span>
                  <span>Weather check: {assessment?.weather_score != null ? `${assessment.weather_score}/100` : "not scored"}</span>
                </div>
              </div>
            </section>

            <section className="space-y-2">
              <SectionHead n={5} title="What the farmer reported" hint="Their own words." />
              <div className="premium-card p-5 space-y-3">
                <p className="text-sm text-slate-700 leading-relaxed">{claim.description}</p>

                {claim.officer_remarks && (
                  <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3">
                    <strong>Your earlier note:</strong> {claim.officer_remarks}
                  </p>
                )}

                {decision && (
                  <details className="border-t border-slate-100 pt-3 group">
                    <summary className="cursor-pointer text-xs font-bold text-slate-600 flex items-center gap-1.5 list-none">
                      <ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" />
                      Show technical model details (for records)
                    </summary>
                    <div className="mt-3 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                        <TechStat label="Damage score" value={`${decision.score}/100`} />
                        <TechStat
                          label="Confidence"
                          value={decision.confidence != null ? `${Math.round(decision.confidence * 100)}%` : "—"}
                        />
                        <TechStat label="Model basis" value={decision.basis || "not recorded"} />
                      </div>

                      {decision.p_no_damage != null && decision.p_moderate != null && decision.p_severe != null && (
                        <div className="space-y-2.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Model probability</p>
                          <ProbBar label="No damage" value={decision.p_no_damage} cls="bg-emerald-500" />
                          <ProbBar label="Some damage" value={decision.p_moderate} cls="bg-amber-500" />
                          <ProbBar label="Severe damage" value={decision.p_severe} cls="bg-rose-500" />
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
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Raw signal readings</p>
                          {Object.entries(evidence.signals).map(([key, sig]: [string, any]) => (
                            <div key={key} className="text-[11px] text-slate-600 border-b border-slate-100 pb-1">
                              <span className="font-semibold text-slate-800">{sig.name}</span>
                              {" · "}
                              {sig.value ?? "no value"} {sig.unit} · {sig.provenance} · confidence{" "}
                              {Math.round((sig.confidence ?? 0) * 100)}% · {sig.reason}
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
          <aside className="space-y-4 lg:sticky lg:top-20 self-start">
            <section className="premium-card p-5 space-y-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Step 6</p>
                <h3 className="text-base font-bold text-slate-900">Your decision</h3>
                <p className="text-xs text-slate-500 mt-0.5">Pick one. Your name and time are saved with the claim.</p>
              </div>

              {error && <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">{error}</div>}

              {claim.status === "approved" ? (
                <div className="space-y-2">
                  <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-xs flex items-start gap-2">
                    <CheckCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>The claim is approved. Pay the farmer to finish.</span>
                  </div>
                  <button
                    onClick={handlePayout}
                    disabled={actionLoading}
                    className="w-full flex items-center justify-center gap-2 bg-[#15803d] hover:bg-[#166534] disabled:opacity-50 text-white text-sm font-bold py-3 rounded-xl transition-colors"
                  >
                    {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <IndianRupee className="w-4 h-4" />}
                    Pay the farmer
                  </button>
                </div>
              ) : claim.status === "payout_processed" ? (
                <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-200 rounded-xl text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <CheckCircle className="w-4 h-4" />
                    Paid to farmer
                  </div>
                  <p className="mt-1">
                    {claim.payout_amount != null
                      ? `₹${claim.payout_amount.toLocaleString()} marked for payment.`
                      : "Payout amount not recorded."}
                  </p>
                </div>
              ) : claim.status === "rejected" ? (
                <div className="p-3 bg-red-50 text-red-900 border border-red-200 rounded-xl text-xs">
                  <div className="flex items-center gap-2 font-bold">
                    <XCircle className="w-4 h-4" />
                    Claim rejected
                  </div>
                  {claim.officer_remarks && <p className="mt-1">{claim.officer_remarks}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  {!hasVerifiedPhotos && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-[11px] text-amber-900 flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>No genuine farmer photo yet. Approve and reject stay locked — ask for a photo first.</span>
                    </div>
                  )}

                  <button
                    onClick={() => handleDecision("approve")}
                    disabled={actionLoading || !hasVerifiedPhotos}
                    className="w-full flex items-center gap-3 bg-[#15803d] hover:bg-[#166534] disabled:opacity-40 text-white text-left px-4 py-3 rounded-xl transition-colors"
                  >
                    {actionLoading ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" /> : <CheckCircle className="w-5 h-5 shrink-0" />}
                    <span>
                      <span className="block text-sm font-bold">Approve and pay</span>
                      <span className="block text-[11px] text-emerald-50">Damage is real — the farmer gets money</span>
                    </span>
                  </button>

                  <button
                    onClick={() => handleDecision("reject")}
                    disabled={actionLoading || !hasVerifiedPhotos}
                    className="w-full flex items-center gap-3 bg-white border border-red-300 hover:bg-red-50 disabled:opacity-40 text-red-800 text-left px-4 py-3 rounded-xl transition-colors"
                  >
                    <XCircle className="w-5 h-5 shrink-0" />
                    <span>
                      <span className="block text-sm font-bold">Reject claim</span>
                      <span className="block text-[11px] text-red-700">No real damage — no payment</span>
                    </span>
                  </button>

                  <button
                    onClick={handleRequestEvidence}
                    disabled={actionLoading}
                    className="w-full flex items-center gap-3 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-left px-4 py-3 rounded-xl transition-colors"
                  >
                    <Camera className="w-5 h-5 shrink-0 text-amber-600" />
                    <span>
                      <span className="block text-sm font-bold">Ask for fresh photos</span>
                      <span className="block text-[11px] text-slate-500">Sends the claim back to the farmer</span>
                    </span>
                  </button>

                  {pendingDecision && !decision && decisionUnavailable && (
                    <p className="text-[11px] text-slate-500 pt-1">
                      The automated recommendation could not be loaded. Decide from the evidence above.
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="premium-card p-5 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Claim details</h3>
              <InfoRow icon={<ShieldCheck className="w-3.5 h-3.5" />} label="Farmer" value={claim.farmer_name} />
              <InfoRow icon={<MapPin className="w-3.5 h-3.5" />} label="Farm" value={claim.farm_name} />
              <InfoRow
                icon={<AlertCircle className="w-3.5 h-3.5" />}
                label="Damage type"
                value={claim.claim_type ? claim.claim_type.charAt(0).toUpperCase() + claim.claim_type.slice(1) : "—"}
              />
              <InfoRow
                icon={<CalendarDays className="w-3.5 h-3.5" />}
                label="Filed on"
                value={claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString() : "—"}
              />
              {claim.payout_amount != null && (
                <InfoRow
                  icon={<IndianRupee className="w-3.5 h-3.5" />}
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
      </main>
    </div>
  );
}

function SectionHead({ n, title, hint }: { n: number; title: string; hint: string }) {
  return (
    <div className="flex items-start gap-3 px-1">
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

/** Three-dot traffic light; the active dot is the AI verdict. */
function TrafficLight({ active }: { active?: "green" | "yellow" | "red" }) {
  const dots: { key: "red" | "yellow" | "green"; cls: string }[] = [
    { key: "red", cls: "bg-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.25)]" },
    { key: "yellow", cls: "bg-amber-400 shadow-[0_0_0_3px_rgba(251,191,36,0.25)]" },
    { key: "green", cls: "bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.25)]" },
  ];
  return (
    <div className="flex sm:flex-col gap-2 rounded-full sm:rounded-2xl bg-white/70 border border-white/80 p-2.5">
      {dots.map((d) => (
        <span
          key={d.key}
          className={`w-4 h-4 rounded-full transition-all ${
            active === d.key ? d.cls : "bg-slate-300/60"
          }`}
        />
      ))}
    </div>
  );
}

function MiniStat({ label, value, capitalize }: { label: string; value: string; capitalize?: boolean }) {
  return (
    <div className="rounded-xl bg-white/70 border border-white/80 px-3 py-1.5">
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className={`block text-sm font-extrabold text-slate-900 leading-tight ${capitalize ? "capitalize" : ""}`}>
        {value}
      </span>
    </div>
  );
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
        {icon}
        {label}
      </span>
      <span className="text-xs font-semibold text-slate-900 text-right max-w-[60%]">{value}</span>
    </div>
  );
}

function WeatherStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
      <div className="flex items-center gap-1.5 text-slate-500 text-[10px] font-semibold uppercase tracking-wide">
        {icon}
        {label}
      </div>
      <p className="text-base font-bold text-slate-900 mt-1 tabular-nums">{value}</p>
    </div>
  );
}

function TechStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      <span className="block text-sm font-bold text-slate-900 mt-0.5 capitalize">{value}</span>
    </div>
  );
}

function ProbBar({ label, value, cls }: { label: string; value: number; cls: string }) {
  const pct = Math.min(100, Math.max(0, value * 100));
  return (
    <div>
      <div className="flex justify-between text-[11px] mb-1">
        <span className="text-slate-600">{label}</span>
        <span className="font-bold text-slate-900 tabular-nums">{pct.toFixed(1)}%</span>
      </div>
      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full ${cls} rounded-full`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
