"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { 
  ArrowLeft, 
  CheckCircle, 
  XCircle, 
  AlertCircle, 
  Loader2,
  MapPin,
  CloudRain,
  Thermometer,
  Wind,
  Droplets
} from "lucide-react";
import Link from "next/link";
import TrafficLight from "@/components/TrafficLight";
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
  images: string[];
  satellite_image?: string | null;
  ndvi_mean?: number | null;
  ndvi_acquisition_date?: string | null;
  ndvi_scene_id?: string | null;
  gee_status?: string | null;
  farm_id?: number;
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
  basis?: "xgboost_probs" | "score_fallback";
  p_no_damage?: number;
  p_moderate?: number;
  p_severe?: number;
  breakdown: {
    satellite: number;
    image: number;
    weather: number;
  };
}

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
            // The cached entry only holds what the farmer submission stored, so
            // assessment, satellite, weather and payout values stay unset.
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
              weather: null
            };
          }
        }
      }

      if (!claimData) {
        throw new Error("Claim not found");
      }

      setClaim(claimData);

      // Fetch AI assessment
      try {
        const assessRes = await fetch(`${API_BASE}/api/v1/ml/analyze/${claimId}/result`, { headers });
        if (assessRes.ok) {
          const assessData = await assessRes.json();
          setAssessment(assessData);
        }
      } catch (e) {}

      // Fetch traffic light decision. A failure shows no decision at all rather
      // than a fabricated verdict.
      setDecision(null);
      setDecisionUnavailable(false);
      try {
        const decisionRes = await fetch(`${API_BASE}/api/v1/decision/evaluate/${claimId}`, {
          method: "POST",
          headers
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
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          action,
          remarks: action === "approve" 
            ? "Approved after AI verification and evidence review" 
            : "Rejected due to insufficient damage evidence"
        })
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

  async function handlePayout() {
    setActionLoading(true);
    setError("");
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`${API_BASE}/api/v1/officer/claims/${claimId}/payout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` }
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
      <div className="min-h-screen bg-[#F7F9F5] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1B5E20]" />
      </div>
    );
  }

  if (!claim) return <div className="p-8 text-[#374151]">Claim not found</div>;

  const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

  return (
    <div className="min-h-screen bg-[#F7F9F5]">
      {/* Government Header */}
      <div className="bg-[#E8F5E9] text-[#1B5E20] text-xs py-2 px-4 text-center font-semibold border-b border-[#E5EBE3]">
        भारत सरकार | Government of India | Ministry of Agriculture & Farmers Welfare
      </div>

      <div className="bg-white border-b border-[#E5EBE3]">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center gap-3">
          <Link href="/dashboard/officer/claims" className="p-1.5 hover:bg-slate-100 rounded">
            <ArrowLeft className="w-5 h-5 text-[#374151]" />
          </Link>
          <div>
            <h1 className="text-base font-semibold text-[#1B5E20]">Claim #{claimId}</h1>
            <p className="text-xs text-[#5B6B5B]">Review AI assessment and evidence</p>
          </div>
        </div>
      </div>

      <main className="max-w-7xl mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          
          {/* LEFT: Claim Info */}
          <div className="space-y-4">
            <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
              <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-4">
                Claim Information
              </h3>
              <div className="space-y-3 text-sm">
                <InfoRow label="Farmer" value={claim.farmer_name} />
                <InfoRow label="Farm" value={claim.farm_name} />
                <InfoRow label="Damage Type" value={claim.claim_type} capitalize />
                <InfoRow 
                  label="Submitted" 
                  value={claim.submitted_at ? new Date(claim.submitted_at).toLocaleString() : "-"} 
                />
                <div className="pt-3 border-t border-slate-100">
                  <span className="text-[#5B6B5B] block text-xs mb-1 uppercase tracking-wide">Description</span>
                  <p className="text-slate-800 leading-relaxed">{claim.description}</p>
                </div>
              </div>
            </div>

            <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
              <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-3">
                Current Status
              </h3>
              <StatusBadge status={claim.status} />
              {claim.officer_remarks && (
                <p className="mt-3 text-xs text-[#374151] bg-[#F7F9F5] p-2.5 rounded border border-[#E5EBE3]">
                  {claim.officer_remarks}
                </p>
              )}
            </div>
          </div>

          {/* CENTER: Evidence Review */}
          <div className="space-y-4">
            {/* Satellite Analysis: direct API image */}
            <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
              <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-3">
                Evidence Review: Satellite Analysis (Sentinel-2 NDVI)
              </h3>
              
              <div className="h-52 bg-slate-100 rounded-lg border border-[#E5EBE3] overflow-hidden relative">
                {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? (
                  <img 
                    src={`${backendUrl}/api/v1/claims/${claimId}/satellite-image`}
                    alt="Sentinel-2 NDVI measurement"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      const canvas = document.createElement('canvas');
                      canvas.width = 800; canvas.height = 320;
                      const ctx = canvas.getContext('2d');
                      if (ctx) {
                        ctx.fillStyle = '#F1F5F0';
                        ctx.fillRect(0, 0, 800, 320);
                        ctx.fillStyle = '#5B6B5B';
                        ctx.font = 'bold 20px sans-serif';
                        ctx.fillText('NDVI image unavailable', 24, 150);
                        ctx.font = '14px sans-serif';
                        ctx.fillText('The stored measurement could not be rendered.', 24, 180);
                        (e.target as HTMLImageElement).src = canvas.toDataURL();
                      }
                    }}
                  />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center px-6">
                    <p className="text-sm font-semibold text-[#374151]">No satellite reading</p>
                    <p className="text-xs text-[#5B6B5B] mt-1">
                      No cloud-free Sentinel-2 scene covers this farm yet.
                    </p>
                  </div>
                )}
                
                <div className="absolute bottom-2 right-2 bg-white/95 px-2.5 py-1 rounded text-xs font-semibold text-[#1B5E20] border border-[#E5EBE3] shadow-sm">
                  NDVI Mean: {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined ? claim.ndvi_mean : "Not available"}
                </div>
              </div>
              
              <div className="flex items-center justify-between mt-2">
                <p className="text-xs text-[#374151]">
                  {claim.ndvi_mean !== null && claim.ndvi_mean !== undefined
                    ? `Sentinel-2 L2A surface reflectance${claim.ndvi_acquisition_date ? ` · ${claim.ndvi_acquisition_date}` : ""}`
                    : "No Sentinel-2 reading for this farm"}
                </p>
                <p className="text-xs font-bold text-[#1B5E20]">
                  Score: {assessment?.satellite_score !== null && assessment?.satellite_score !== undefined
                    ? `${assessment.satellite_score}/100`
                    : "Not available"}
                </p>
              </div>
            </div>
              {/* Farmer Photos - REAL IMAGES WITH AUTHENTICITY BADGES */}
              <div className="mb-4 bg-white border border-[#E5EBE3] rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 text-teal-600" />
                    <p className="text-xs font-semibold text-[#1B5E20]">
                      Farmer Uploaded Photos ({claim.images.length})
                    </p>
                  </div>
                </div>
                
                {claim.images.length === 0 ? (
                  <div className="h-24 bg-[#F7F9F5] rounded-lg border border-dashed border-slate-300 flex items-center justify-center">
                    <p className="text-xs text-slate-400">No photos uploaded by farmer</p>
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
                        <div key={idx} className="border border-[#E5EBE3] rounded-lg p-2 bg-[#F7F9F5] space-y-1.5">
                          <div className="aspect-video rounded overflow-hidden bg-slate-100 relative">
                            <img 
                              src={imgUrl.startsWith("http") ? imgUrl : `${backendUrl}${imgUrl}`}
                              alt={`Evidence ${idx + 1}`}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = `https://via.placeholder.com/300x200/e2e8f0/64748b?text=Farmer+Photo+${idx+1}`;
                              }}
                            />
                          </div>

                          <div className="text-[11px] space-y-1">
                            {isVerified ? (
                              <div className="bg-green-100 text-[#1B5E20] border border-green-300 px-2 py-0.5 rounded font-bold flex items-center gap-1">
                                <CheckCircle className="w-3 h-3 text-green-700" />
                                <span>Verified Original</span>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                {flags.map((flag: string, fIdx: number) => (
                                  <div key={fIdx} className="bg-amber-100 text-amber-800 border border-amber-300 px-2 py-0.5 rounded font-medium text-[10px] flex items-center gap-1">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    <span>
                                      {flag === "no_location_data" && "No location data"}
                                      {flag === "stale_photo" && "Photo taken more than 48h ago"}
                                      {flag === "duplicate_photo" && "Duplicate photo"}
                                      {flag === "location_mismatch" && "Location mismatch (over 500m)"}
                                      {flag === "possible_screenshot" && "Possible screenshot"}
                                    </span>
                                  </div>
                                ))}
                                {flags.length === 0 && (
                                  <div className="bg-amber-100 text-amber-800 px-2 py-0.5 rounded text-[10px] flex items-center gap-1">
                                    <AlertCircle className="w-3 h-3 shrink-0" /> Unverified Photo
                                  </div>
                                )}
                              </div>
                            )}

                            {(capturedAt || (lat && lng)) && (
                              <div className="text-[10px] text-[#5B6B5B] pt-0.5 border-t border-slate-200 flex flex-wrap justify-between">
                                {capturedAt && <span>Taken: {new Date(capturedAt).toLocaleDateString()}</span>}
                                {lat && lng && <span>GPS: {lat.toFixed(4)}, {lng.toFixed(4)}</span>}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <p className="text-xs text-[#374151] mt-3 font-semibold flex items-center justify-between">
                  <span>Image Analysis Score:</span>
                  <span className="font-bold text-[#1B5E20]">
                    {claim.images.length === 0
                      ? "No photos"
                      : assessment?.image_score != null
                        ? `${assessment.image_score}/100`
                        : "Not available"}
                  </span>
                </p>
              </div>

              {/* TASK 3: Officer Supplementary Photos */}
              <div className="mb-4 bg-white border border-[#E5EBE3] rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-[#1B5E20]">
                    Officer Field Inspection Photos (Supplementary)
                  </p>
                  <label className="text-[11px] bg-[#E8F5E9] border border-[#2E7D32] text-[#1B5E20] px-2.5 py-1 rounded font-bold cursor-pointer hover:bg-[#2E7D32] hover:text-white transition">
                    + Add Field Inspection Photo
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
                            body: formData
                          });
                          await fetchClaimData();
                        } catch (err) {
                          console.error("Officer image upload failed:", err);
                        }
                      }}
                    />
                  </label>
                </div>
                <p className="text-[11px] text-[#5B6B5B]">
                  Supplementary field visit inspection evidence captured by Agriculture Officer.
                </p>
              </div>

              {/* Weather Validation: live data */}
              <div className="bg-white border border-[#E5EBE3] rounded-lg p-4">
                <div className="flex items-center gap-2 mb-2">
                  <CloudRain className="w-4 h-4 text-cyan-600" />
                  <p className="text-xs font-semibold text-[#1B5E20]">Weather Validation (Open-Meteo)</p>
                  <span className="text-[10px] bg-green-100 text-[#1B5E20] px-1.5 py-0.5 rounded border border-green-200 font-medium">
                    {claim.weather?.status === "live" ? "LIVE API" : "UNAVAILABLE"}
                  </span>
                </div>
                
                <div className="bg-[#F7F9F5] rounded-lg border border-[#E5EBE3] p-3 space-y-2.5">
                  <WeatherRow 
                    icon={<CloudRain className="w-3.5 h-3.5" />} 
                    label="Rainfall (48h)" 
                    value={claim.weather?.rainfall_48h != null ? `${claim.weather.rainfall_48h}mm` : "Not available"}
                  />
                  <WeatherRow 
                    icon={<Wind className="w-3.5 h-3.5" />} 
                    label="Wind Speed" 
                    value={claim.weather?.wind_speed != null ? `${claim.weather.wind_speed} km/h` : "Not available"}
                  />
                  <WeatherRow 
                    icon={<Thermometer className="w-3.5 h-3.5" />} 
                    label="Temperature" 
                    value={claim.weather?.temperature != null ? `${claim.weather.temperature}°C` : "Not available"}
                  />
                  <WeatherRow 
                    icon={<Droplets className="w-3.5 h-3.5" />} 
                    label="Humidity" 
                    value={claim.weather?.humidity != null ? `${claim.weather.humidity}%` : "Not available"}
                  />
                </div>
                
                <div className="flex items-center justify-between mt-2">
                  <p className="text-xs text-[#5B6B5B]">
                    Source: {claim.weather?.source || "No weather source"}
                  </p>
                  <p className="text-xs font-bold text-[#1B5E20]">
                    Score: {assessment?.weather_score != null ? `${assessment.weather_score}/100` : "Not available"}
                  </p>
                </div>
              </div>
            </div>

          {/* RIGHT: Traffic Light + Decision */}
          <div className="space-y-4">
            <VerificationTrailCard 
              claimId={Number(claimId)} 
              claimStatus={claim.status} 
              payoutAmount={claim.payout_amount ?? undefined} 
              isOfficer={true} 
              onPayoutProcessed={fetchClaimData} 
            />
            <EvidencePanel evidence={(claim as any)?.ai_evidence || (decision as any)?.ai_evidence} />

            {decisionUnavailable && (
              <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
                <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-2">
                  Automated Decision
                </h3>
                <p className="text-xs text-[#5B6B5B]">
                  The automated decision could not be loaded. Review the evidence above before deciding.
                </p>
              </div>
            )}

            {decision && (
              <TrafficLight 
                light={decision.light} 
                score={decision.score} 
                message={`Automated AI analysis complete: ${claim.claim_type.toUpperCase()} damage evaluated against satellite index and field photos.`}
                size="lg"
              />
            )}

            {/* TASK 4: XGBoost Calibrated Class Probabilities Bar Chart */}
            {decision &&
              decision.p_no_damage != null &&
              decision.p_moderate != null &&
              decision.p_severe != null && (
              <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider">
                    XGBoost Model Class Probabilities
                  </h3>
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold border ${
                    decision.basis === "xgboost_probs" 
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300" 
                      : "bg-slate-100 text-slate-700 border-slate-300"
                  }`}>
                    {decision.basis === "xgboost_probs" ? "XGBoost Driven" : "Score Fallback"}
                  </span>
                </div>
                
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#374151] font-medium">No Damage (Green)</span>
                      <span className="font-mono font-bold text-emerald-700">
                        {(decision.p_no_damage * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <div 
                        className="h-full bg-emerald-500 transition-all duration-300" 
                        style={{ width: `${Math.min(100, Math.max(0, decision.p_no_damage * 100))}%` }} 
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#374151] font-medium">Moderate Damage (Yellow)</span>
                      <span className="font-mono font-bold text-amber-700">
                        {(decision.p_moderate * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <div 
                        className="h-full bg-amber-500 transition-all duration-300" 
                        style={{ width: `${Math.min(100, Math.max(0, decision.p_moderate * 100))}%` }} 
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[#374151] font-medium">Severe Damage (Red)</span>
                      <span className="font-mono font-bold text-rose-700">
                        {(decision.p_severe * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                      <div 
                        className="h-full bg-rose-500 transition-all duration-300" 
                        style={{ width: `${Math.min(100, Math.max(0, decision.p_severe * 100))}%` }} 
                      />
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between">
                  <span>Decision Basis: <strong className="text-slate-700">{decision.basis || "not recorded"}</strong></span>
                  <span>Confidence: <strong className="text-slate-700">{decision.confidence != null ? `${(decision.confidence * 100).toFixed(0)}%` : "Not available"}</strong></span>
                </div>
              </div>
            )}

            {decision?.breakdown && (
              <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
                <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-3">
                  AI Score Breakdown
                </h3>
                <div className="space-y-3">
                  <ScoreBar label="Satellite (NDVI)" score={decision.breakdown.satellite} color="blue" />
                  <ScoreBar 
                    label="Image Evidence" 
                    score={claim.images.length > 0 ? decision.breakdown.image : 0} 
                    displayValue={claim.images.length > 0 ? `${decision.breakdown.image}/100` : "0/N/A"}
                    color="teal" 
                  />
                  <ScoreBar label="Weather" score={decision.breakdown.weather} color="cyan" />
                </div>
                <div className="mt-3 pt-3 border-t border-slate-100">
                  <p className="text-xs text-[#5B6B5B]">
                    Confidence: {decision.confidence != null ? `${(decision.confidence * 100).toFixed(0)}%` : "Not available"}
                  </p>
                </div>
              </div>
            )}

            <div className="bg-white border border-[#E5EBE3] rounded-lg p-5">
              <h3 className="text-xs font-bold text-[#1B5E20] uppercase tracking-wider mb-3">
                Officer Decision
              </h3>
              
              {error && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-700 mb-3">
                  {error}
                </div>
              )}

              {/* Verification Gate Check */}
              {(() => {
                const verifiedFarmerPhotos = (claim.images || []).filter((img: any) => 
                  typeof img === "object" ? img.verified : true
                );
                const hasVerifiedPhotos = verifiedFarmerPhotos.length > 0;

                if (claim.status === "approved") {
                  return (
                    <div className="space-y-3">
                      <div className="p-3 bg-green-50 text-green-800 border border-green-200 rounded-md text-sm">
                        <div className="flex items-center gap-2">
                          <CheckCircle className="w-4 h-4" />
                          <span className="font-semibold">Claim Approved</span>
                        </div>
                        {claim.officer_remarks && (
                          <p className="text-xs mt-1 opacity-80">{claim.officer_remarks}</p>
                        )}
                      </div>
                      <button
                        onClick={() => handlePayout()}
                        disabled={actionLoading}
                        className="w-full flex items-center justify-center gap-2 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium py-2.5 rounded-md transition-colors"
                      >
                        {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                        Process Payout
                      </button>
                      <p className="text-xs text-[#5B6B5B] text-center">
                        Farmer will see status change to "Paid"
                      </p>
                    </div>
                  );
                }

                if (claim.status === "payout_processed") {
                  return (
                    <div className="p-3 bg-blue-50 text-blue-800 border border-blue-200 rounded-md">
                      <div className="flex items-center gap-2">
                        <CheckCircle className="w-4 h-4" />
                        <span className="font-semibold">Payout Processed</span>
                      </div>
                      <p className="text-xs mt-1 opacity-80">
                        {claim.payout_amount != null
                          ? `₹${claim.payout_amount.toLocaleString()} marked for disbursement`
                          : "Payout amount not recorded"}
                      </p>
                    </div>
                  );
                }

                if (claim.status === "rejected") {
                  return (
                    <div className="p-3 bg-red-50 text-red-800 border border-red-200 rounded-md text-sm">
                      <div className="flex items-center gap-2">
                        <XCircle className="w-4 h-4" />
                        <span className="font-semibold">Claim Rejected</span>
                      </div>
                      {claim.officer_remarks && (
                        <p className="text-xs mt-1 opacity-80">{claim.officer_remarks}</p>
                      )}
                    </div>
                  );
                }

                return (
                  <div className="space-y-2">
                    {!hasVerifiedPhotos && (
                      <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-xs text-amber-800 font-medium mb-2 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>0 verified farmer photos. "Approve" and "Reject" are disabled. Only "Request More Evidence" is permitted.</span>
                      </div>
                    )}
                    
                    <button
                      onClick={() => handleDecision("approve")}
                      disabled={actionLoading || !hasVerifiedPhotos}
                      className="w-full flex items-center justify-center gap-2 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white text-sm font-medium py-2.5 rounded-md transition-colors"
                    >
                      {actionLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                      Approve Claim
                    </button>

                    <button
                      onClick={() => handleDecision("reject")}
                      disabled={actionLoading || !hasVerifiedPhotos}
                      className="w-full flex items-center justify-center gap-2 bg-white border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-40 text-sm font-medium py-2.5 rounded-md transition-colors"
                    >
                      <XCircle className="w-4 h-4" />
                      Reject Claim
                    </button>

                    <button 
                      onClick={async () => {
                        setActionLoading(true);
                        try {
                          const token = localStorage.getItem("access_token");
                          await fetch(`${API_BASE}/api/v1/officer/claims/${claimId}/decision`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                            body: JSON.stringify({ action: "request_evidence", remarks: "Requested fresh verified geotagged photos from farmer." })
                          });
                          await fetchClaimData();
                        } catch (e) {}
                        setActionLoading(false);
                      }}
                      disabled={actionLoading}
                      className="w-full flex items-center justify-center gap-2 bg-white border border-slate-300 text-[#1B5E20] hover:bg-[#F7F9F5] text-sm font-medium py-2.5 rounded-md transition-colors"
                    >
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      Request More Evidence
                    </button>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

function InfoRow({ label, value, capitalize }: { label: string; value: string; capitalize?: boolean }) {
  return (
    <div className="flex justify-between items-start">
      <span className="text-[#5B6B5B] text-xs uppercase tracking-wide">{label}</span>
      <span className={`font-medium text-[#1B5E20] text-right max-w-[60%] ${capitalize ? "capitalize" : ""}`}>
        {value}
      </span>
    </div>
  );
}

function WeatherRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-xs text-[#1B5E20]">
      <div className="flex items-center gap-2">
        <span className="text-[#5B6B5B]">{icon}</span>
        <span>{label}</span>
      </div>
      <span className="font-semibold text-[#1B5E20]">{value}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    submitted: "bg-blue-50 text-blue-700 border-blue-200",
    under_review: "bg-amber-50 text-amber-700 border-amber-200",
    approved: "bg-green-50 text-[#1B5E20] border-green-200",
    rejected: "bg-red-50 text-red-700 border-red-200",
    payout_processed: "bg-blue-50 text-blue-700 border-blue-200",
  };
  
  const labels: Record<string, string> = {
    submitted: "Submitted",
    under_review: "Under Review",
    approved: "Approved",
    rejected: "Rejected",
    payout_processed: "Paid",
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium border ${styles[status] || styles.submitted}`}>
      {labels[status] || (status === "under_review" ? "Under Review" : status)}
    </span>
  );
}

function ScoreBar({ label, score, displayValue, color }: { label: string; score: number; displayValue?: string; color: string }) {
  const colorMap: Record<string, string> = {
    blue: "bg-blue-500",
    teal: "bg-teal-500",
    cyan: "bg-cyan-500",
  };
  
  return (
    <div>
      <div className="flex justify-between text-xs mb-1">
        <span className="text-[#374151]">{label}</span>
        <span className="font-semibold text-[#1B5E20]">{displayValue || `${score}/100`}</span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div 
          className={`h-full ${colorMap[color]} rounded-full transition-all duration-1000`} 
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}
