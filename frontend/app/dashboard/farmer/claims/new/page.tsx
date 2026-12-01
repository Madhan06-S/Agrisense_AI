"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Loader2,
  X,
  MapPin,
  CloudRain,
  Bug,
  Wind,
  ThermometerSun,
  CloudLightning,
  ShieldCheck,
  Check,
  Camera,
  Images,
  Info,
  AlertTriangle
} from "lucide-react";
import Link from "next/link";

interface Farm {
  id: number;
  name: string;
  crop_type: string;
  area_hectares: number | null;
  insurance_policy_number: string | null;
  village: string | null;
  district: string | null;
  boundary: { type: "Polygon"; coordinates: number[][][] } | null;
}

const DAMAGE_TYPES = [
  { id: "flood", label: "Flood / Waterlogging", icon: <CloudRain className="w-5 h-5" /> },
  { id: "drought", label: "Drought", icon: <ThermometerSun className="w-5 h-5" /> },
  { id: "pest", label: "Pest / Disease", icon: <Bug className="w-5 h-5" /> },
  { id: "cyclone", label: "Cyclone / Storm", icon: <Wind className="w-5 h-5" /> },
  { id: "hailstorm", label: "Hailstorm", icon: <CloudLightning className="w-5 h-5" /> },
  { id: "fire", label: "Fire", icon: <AlertTriangle className="w-5 h-5" /> },
  { id: "other", label: "Other natural calamity", icon: <ShieldCheck className="w-5 h-5" /> },
];

const STEP_LABELS = ["Select farm", "What happened", "Evidence", "Review"];

export default function FileClaimPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [farms, setFarms] = useState<Farm[]>([]);
  const [selectedFarm, setSelectedFarm] = useState<Farm | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    farm_id: "",
    claim_type: "",
    description: "",
    loss_date: "",
    images: [] as File[]
  });

  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [uploadError, setUploadError] = useState("");
  const [submitError, setSubmitError] = useState("");

  const [photoVerifications, setPhotoVerifications] = useState<Array<{
    verified: boolean;
    flags: string[];
    latitude?: number;
    longitude?: number;
    camera_model?: string;
  }>>([]);
  const [verifyingPhoto, setVerifyingPhoto] = useState(false);
  const [claimantLocation, setClaimantLocation] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);

  useEffect(() => {
    fetchFarms();
  }, []);

  async function fetchFarms() {
    try {
      const token = localStorage.getItem("access_token");
      let loadedFarms: Farm[] = [];

      if (token) {
        try {
          const res = await fetch("/api/v1/farms", {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (res.ok) {
            const apiData = await res.json();
            if (Array.isArray(apiData)) {
              loadedFarms = apiData.map((f: any) => ({
                id: f.id,
                name: f.name || f.farm_name || `Farm #${f.id}`,
                crop_type: f.crop_type || "Not recorded",
                area_hectares: typeof f.area_hectares === "number" ? f.area_hectares : null,
                insurance_policy_number: f.insurance_policy_number || null,
                village: f.village || null,
                district: f.district || null,
                boundary: f.boundary_geojson || f.boundary || null
              }));
            }
          }
        } catch (err) {
          console.warn("Backend fetch farms error:", err);
        }
      }

      if (loadedFarms.length === 0) {
        const cached = localStorage.getItem("agrisense_cached_farms");
        if (cached) {
          try {
            const parsed = JSON.parse(cached);
            loadedFarms = parsed.map((f: any) => ({
              id: f.id,
              name: f.name || f.farm_name || `Farm #${f.id}`,
              crop_type: f.crop_type || "Not recorded",
              area_hectares: typeof f.area_hectares === "number" ? f.area_hectares : null,
              insurance_policy_number: f.insurance_policy_number || null,
              village: f.village || null,
              district: f.district || null,
              boundary: f.boundary || null
            }));
          } catch {}
        }
      }

      setFarms(loadedFarms);
    } catch (e) {
      console.error("Failed to load farms:", e);
    } finally {
      setLoading(false);
    }
  }

  function handleSelectFarm(farm: Farm) {
    setFormData(prev => ({ ...prev, farm_id: String(farm.id) }));
    setSelectedFarm(farm);
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    const remaining = 5 - formData.images.length;
    const toAdd = files.slice(0, remaining);

    if (toAdd.length === 0) return;

    setUploadError("");
    for (const file of toAdd) {
      if (file.size > 10 * 1024 * 1024) {
        setUploadError(`${file.name} is too large. Maximum 10 MB.`);
        return;
      }
      if (!file.type.startsWith("image/")) {
        setUploadError(`${file.name} is not an image.`);
        return;
      }
    }

    let currentGps = claimantLocation;
    if (!currentGps && typeof window !== "undefined" && navigator.geolocation) {
      currentGps = await new Promise<{ lat: number; lng: number; accuracy: number } | null>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy }),
          () => resolve(null),
          { timeout: 3000 }
        );
      });
      if (currentGps) setClaimantLocation(currentGps);
    }

    setVerifyingPhoto(true);

    const newImages = [...formData.images, ...toAdd];
    setFormData(prev => ({ ...prev, images: newImages }));

    const newPreviews = toAdd.map(file => URL.createObjectURL(file));
    setPreviewUrls(prev => [...prev, ...newPreviews]);

    const token = localStorage.getItem("access_token");
    const newVerifications = [...photoVerifications];

    for (const file of toAdd) {
      try {
        const bodyData = new FormData();
        bodyData.append("file", file);
        if (formData.farm_id) bodyData.append("farm_id", formData.farm_id);
        if (currentGps) {
          bodyData.append("client_lat", String(currentGps.lat));
          bodyData.append("client_lng", String(currentGps.lng));
        }

        const headers: Record<string, string> = {};
        if (token) headers["Authorization"] = `Bearer ${token}`;

        const res = await fetch("/api/v1/claims/verify-image", {
          method: "POST",
          headers,
          body: bodyData
        });

        if (res.ok) {
          const result = await res.json();
          newVerifications.push({
            verified: result.verified,
            flags: result.authenticity_flags || [],
            latitude: result.latitude,
            longitude: result.longitude,
            camera_model: result.camera_model
          });
        } else {
          const isFresh = file.lastModified > Date.now() - 48 * 3600 * 1000;
          newVerifications.push({
            verified: isFresh,
            flags: isFresh ? [] : ["stale_photo"]
          });
        }
      } catch {
        const isFresh = file.lastModified > Date.now() - 48 * 3600 * 1000;
        newVerifications.push({
          verified: isFresh,
          flags: isFresh ? [] : ["stale_photo"]
        });
      }
    }

    setPhotoVerifications(newVerifications);
    setVerifyingPhoto(false);
  }

  function removeImage(index: number) {
    const newImages = formData.images.filter((_, i) => i !== index);
    const newPreviews = previewUrls.filter((_, i) => i !== index);
    const newVerifications = photoVerifications.filter((_, i) => i !== index);
    setFormData(prev => ({ ...prev, images: newImages }));
    setPreviewUrls(newPreviews);
    setPhotoVerifications(newVerifications);
  }

  const verifiedPhotosCount = photoVerifications.filter(v => v.verified).length;

  async function handleSubmit() {
    if (!formData.farm_id) {
      setSubmitError("Select the insured farm first.");
      return;
    }
    if (!formData.claim_type) {
      setSubmitError("Select what damaged the crop.");
      return;
    }
    if (verifiedPhotosCount === 0) {
      setSubmitError("At least one verified photo is required to submit a claim.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      const token = localStorage.getItem("access_token");

      const baseDescription = formData.description.trim();
      const finalDescription = formData.loss_date
        ? `Damage noticed on ${formData.loss_date}. ${baseDescription}`.trim()
        : baseDescription;

      const payload = {
        farm_id: parseInt(formData.farm_id, 10),
        claim_type: formData.claim_type,
        damage_type: formData.claim_type,
        coverage_type: "Standing Crop / Yield Loss",
        description: finalDescription || null,
        insured_snapshot_id: `SNAP-FARM${formData.farm_id}-V1`,
        insured_boundary_version: 1,
        claimant_current_location: claimantLocation
      };

      let createdClaimId = Date.now();

      if (token) {
        try {
          const claimRes = await fetch("/api/v1/claims", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(payload)
          });

          if (claimRes.ok) {
            const claimData = await claimRes.json();
            if (claimData.claim_id) {
              createdClaimId = claimData.claim_id;
            }
            if (formData.images.length > 0) {
              const imageForm = new FormData();
              formData.images.forEach(img => imageForm.append("files", img));
              if (claimantLocation) {
                imageForm.append("client_lat", String(claimantLocation.lat));
                imageForm.append("client_lng", String(claimantLocation.lng));
              }
              imageForm.append("uploaded_by_role", "farmer");

              await fetch(`/api/v1/claims/${createdClaimId}/images`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}` },
                body: imageForm
              }).catch(() => {});
            }
          } else {
            const errText = await claimRes.text().catch(() => "");
            throw new Error(errText || "Claim could not be saved. Please try again.");
          }
        } catch (err: any) {
          if (err?.message && err.message !== "Failed to fetch") {
            throw err;
          }
          console.warn("Backend submit error, fallback to local save:", err);
        }
      }

      const newClaimRecord = {
        id: createdClaimId,
        farm_id: parseInt(formData.farm_id, 10),
        claim_type: formData.claim_type,
        description: finalDescription,
        status: "submitted",
        submitted_at: new Date().toISOString(),
        ai_score: null,
        officer_remarks: null,
        payout_amount: null,
        damage_percent: null,
        farm_area: selectedFarm?.area_hectares ?? null,
        sum_insured: null,
        images: formData.images.map((_, idx) => ({
          id: idx + 1,
          url: previewUrls[idx] || "",
          verified: photoVerifications[idx]?.verified || false,
          authenticity_flags: photoVerifications[idx]?.flags || []
        }))
      };

      try {
        const cached = localStorage.getItem("agrisense_cached_claims");
        const list = cached ? JSON.parse(cached) : [];
        localStorage.setItem("agrisense_cached_claims", JSON.stringify([newClaimRecord, ...list]));
      } catch (e) {
        console.error("Local claim caching error:", e);
      }

      router.push("/dashboard/farmer/claims");
    } catch (e: any) {
      setSubmitError(e?.message || "Submission failed. Please try again.");
      setSubmitting(false);
    }
  }

  const canProceed = () => {
    if (step === 1) return formData.farm_id !== "";
    if (step === 2) return formData.claim_type !== "";
    if (step === 3) return verifiedPhotosCount > 0;
    return true;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F7F9F5] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#5B6B5B]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F7F9F5] text-[#374151]">
      <div className="bg-white border-b border-[#E5EBE3]">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-3">
          <Link href="/dashboard/farmer/claims" className="p-2 hover:bg-[#F7F9F5] rounded-lg text-[#1B5E20]">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-base font-bold text-[#1B5E20]">File a crop damage claim</h1>
            <p className="text-xs text-[#5B6B5B]">Step {step} of 4</p>
          </div>
        </div>
      </div>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-white p-3 border border-[#E5EBE3] rounded-xl">
          {STEP_LABELS.map((label, i) => {
            const id = i + 1;
            const isCompleted = id < step;
            const isCurrent = id === step;
            return (
              <button
                key={id}
                type="button"
                onClick={() => isCompleted && setStep(id)}
                disabled={!isCompleted && !isCurrent}
                className={`p-2.5 rounded-lg text-left transition-all ${
                  isCurrent
                    ? "bg-[#1B5E20] text-white shadow-sm font-bold"
                    : isCompleted
                    ? "bg-[#F7F9F5] text-[#1B5E20] hover:bg-[#E8F5E9] font-semibold"
                    : "bg-[#F7F9F5] text-[#9CA3AF] font-normal"
                }`}
              >
                <div className="text-[10px] font-mono opacity-80 uppercase flex items-center gap-1">
                  {isCompleted && <Check className="w-3 h-3" />}
                  <span>{isCompleted ? "Done" : isCurrent ? `Step ${id}` : `Step ${id}`}</span>
                </div>
                <div className={isCurrent ? "text-sm font-extrabold" : "text-xs font-medium"}>
                  {label}
                </div>
              </button>
            );
          })}
        </div>

        <div className="bg-white border border-[#E5EBE3] rounded-2xl p-6 shadow-[0_2px_8px_rgba(0,0,0,0.04)] space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1B5E20]">1. Select the insured farm</h2>
                <p className="text-xs text-[#5B6B5B]">Choose the farm parcel that suffered the loss</p>
              </div>

              {farms.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-[#E5EBE3] rounded-xl">
                  <p className="text-sm text-[#5B6B5B]">No farms registered yet.</p>
                  <Link href="/dashboard/farmer/farms" className="text-sm text-[#1B5E20] underline mt-1 inline-block">
                    Register a farm first
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {farms.map((farm) => (
                    <div
                      key={farm.id}
                      onClick={() => handleSelectFarm(farm)}
                      className={`p-4 border-2 rounded-xl cursor-pointer transition-all ${
                        formData.farm_id === String(farm.id)
                          ? "border-[#2E7D32] bg-[#E8F5E9]/50 shadow-sm"
                          : "border-[#E5EBE3] bg-white hover:border-[#2E7D32]"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-[#E8F5E9] border border-[#2E7D32]/30 rounded-lg text-[#1B5E20]">
                            <MapPin className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="font-bold text-[#1B5E20] text-base">{farm.name}</p>
                            <p className="text-xs text-[#5B6B5B]">
                              {farm.crop_type}
                              {farm.area_hectares ? ` - ${farm.area_hectares.toFixed(2)} ha` : ""}
                              {farm.village ? ` - ${farm.village}` : ""}
                              {farm.district ? `, ${farm.district}` : ""}
                            </p>
                            <p className="text-xs text-[#5B6B5B]">
                              Policy: {farm.insurance_policy_number || "Not issued"}
                            </p>
                          </div>
                        </div>
                        {formData.farm_id === String(farm.id) && (
                          <CheckCircle className="w-6 h-6 text-[#2E7D32]" />
                        )}
                      </div>
                      {formData.farm_id === String(farm.id) && farm.boundary && (
                        <p className="mt-3 pt-3 border-t border-[#EEF2EE] text-xs text-[#374151]">
                          Insured boundary on file for this parcel.
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-[#1B5E20]">2. What happened</h2>
                <p className="text-xs text-[#5B6B5B]">Select the cause of damage and describe the loss</p>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-bold text-[#1B5E20]">What damaged the crop?</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {DAMAGE_TYPES.map((type) => (
                    <div
                      key={type.id}
                      onClick={() => setFormData(prev => ({ ...prev, claim_type: type.id }))}
                      className={`flex items-center gap-3 p-3.5 border-2 rounded-xl cursor-pointer transition-all ${
                        formData.claim_type === type.id
                          ? "border-[#2E7D32] bg-[#E8F5E9]/50"
                          : "border-[#E5EBE3] bg-white hover:border-[#2E7D32]"
                      }`}
                    >
                      <div className="text-[#5B6B5B]">{type.icon}</div>
                      <span className="text-xs font-semibold text-[#1B5E20]">{type.label}</span>
                      {formData.claim_type === type.id && (
                        <CheckCircle className="w-5 h-5 text-[#2E7D32] ml-auto" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                  When did you first notice the damage? <span className="text-[#5B6B5B]">(optional)</span>
                </label>
                <input
                  type="date"
                  value={formData.loss_date}
                  onChange={(e) => setFormData(prev => ({ ...prev, loss_date: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-white border border-[#E5EBE3] rounded-xl focus:outline-none focus:border-[#2E7D32] text-sm text-[#374151]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#374151] mb-1.5">
                  Describe the damage <span className="text-[#5B6B5B]">(optional)</span>
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Extent of damage, affected crop stage, area affected, etc."
                  rows={4}
                  className="w-full px-4 py-2.5 bg-white border border-[#E5EBE3] rounded-xl focus:outline-none focus:border-[#2E7D32] text-sm text-[#374151] placeholder-[#6B7280]"
                />
              </div>

              <div className="p-3 bg-[#F7F9F5] border border-[#E5EBE3] rounded-xl text-xs text-[#5B6B5B] flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Claims are assessed using satellite imagery, weather records and your photos. The more detail you give, the faster the review.</span>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1B5E20]">3. Damage evidence</h2>
                <p className="text-xs text-[#5B6B5B]">Upload clear photos of the damaged crop. At least one verified photo is required.</p>
              </div>

              {uploadError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
                  {uploadError}
                </div>
              )}

              {formData.images.length < 5 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="p-3 bg-[#E8F5E9] border-2 border-[#2E7D32] hover:bg-[#2E7D32] hover:text-white rounded-xl flex items-center justify-center gap-2 cursor-pointer transition text-xs font-bold text-[#1B5E20]">
                    <Camera className="w-4 h-4" />
                    <span>Take field photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      multiple
                      className="sr-only"
                      onChange={handleImageUpload}
                    />
                  </label>

                  <label className="p-3 bg-white border border-[#E5EBE3] hover:border-[#2E7D32] rounded-xl flex items-center justify-center gap-2 cursor-pointer transition text-xs font-semibold text-[#374151]">
                    <Images className="w-4 h-4 text-[#5B6B5B]" />
                    <span>Choose from gallery</span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={handleImageUpload}
                    />
                  </label>
                </div>
              )}

              {verifyingPhoto && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-xs text-blue-700 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                  <span>Running authenticity check (location, freshness, camera)...</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {previewUrls.map((url, idx) => {
                  const ver = photoVerifications[idx];
                  return (
                    <div key={idx} className="relative rounded-xl border border-[#E5EBE3] overflow-hidden bg-white p-2 flex gap-3 items-center">
                      <div className="w-20 h-20 rounded-lg overflow-hidden border border-slate-200 flex-shrink-0 relative">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                      </div>

                      <div className="flex-1 text-xs space-y-1">
                        {ver?.verified ? (
                          <div className="bg-green-50 border border-green-200 text-[#1B5E20] px-2 py-1 rounded font-bold flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5 text-green-600" />
                            <span>Verified</span>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {ver?.flags && ver.flags.length > 0 ? ver.flags.map((flag, fIdx) => (
                              <div key={fIdx} className="bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 rounded font-medium text-[11px] flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>
                                  {flag === "no_location_data" && "No location data, retake with GPS on"}
                                  {flag === "stale_photo" && "Photo taken more than 48 hours ago"}
                                  {flag === "duplicate_photo" && "Duplicate photo detected"}
                                  {flag === "location_mismatch" && "Location too far from farm"}
                                  {flag === "possible_screenshot" && "Possible screenshot, use the camera"}
                                </span>
                              </div>
                            )) : (
                              <div className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded text-[11px] flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" /> Verification pending
                              </div>
                            )}
                          </div>
                        )}

                        {ver?.camera_model && (
                          <p className="text-[10px] text-[#5B6B5B]">Device: {ver.camera_model}</p>
                        )}
                      </div>

                      <button
                        onClick={() => removeImage(idx)}
                        className="w-6 h-6 bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-700 rounded-full flex items-center justify-center transition flex-shrink-0"
                        aria-label="Remove photo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {formData.images.length > 0 && verifiedPhotosCount === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-800 font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600" />
                  <span>At least one photo must be verified before you can submit.</span>
                </div>
              )}

              <p className="text-xs text-[#5B6B5B]">
                Verified: {verifiedPhotosCount}/{formData.images.length}
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[#1B5E20]">4. Review and submit</h2>
                <p className="text-xs text-[#5B6B5B]">Check the details before sending the claim</p>
              </div>

              <div className="bg-[#F7F9F5] border border-[#E5EBE3] rounded-xl p-4 space-y-3 text-xs">
                <ReviewItem label="Insured farm" value={selectedFarm?.name || "Not set"} />
                <ReviewItem label="Crop" value={selectedFarm?.crop_type || "Not set"} />
                <ReviewItem label="Area" value={selectedFarm?.area_hectares ? `${selectedFarm.area_hectares.toFixed(2)} ha` : "Not on file"} />
                <ReviewItem label="Policy" value={selectedFarm?.insurance_policy_number || "Not issued"} />
                <ReviewItem label="Damage type" value={DAMAGE_TYPES.find(t => t.id === formData.claim_type)?.label || "Not set"} />
                <ReviewItem label="Date noticed" value={formData.loss_date || "Not provided"} />
                <ReviewItem label="Description" value={formData.description || "Not provided"} />
                <ReviewItem label="Photos" value={`${formData.images.length} uploaded, ${verifiedPhotosCount} verified`} />
                {claimantLocation && (
                  <ReviewItem label="Location captured" value={`${claimantLocation.lat.toFixed(4)}, ${claimantLocation.lng.toFixed(4)}`} />
                )}
              </div>
            </div>
          )}

          {submitError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
              {submitError}
            </div>
          )}

          <div className="flex justify-between pt-4 border-t border-[#EEF2EE]">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="px-4 py-2.5 text-xs font-bold text-[#374151] hover:text-[#1B5E20] bg-white border border-[#E5EBE3] hover:bg-[#F7F9F5] rounded-xl flex items-center gap-1 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" /> Back
              </button>
            ) : (
              <div />
            )}

            {step < 4 ? (
              <button
                type="button"
                onClick={() => setStep(step + 1)}
                disabled={!canProceed()}
                className="px-5 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white font-extrabold text-xs rounded-xl flex items-center gap-2 shadow-sm transition-colors"
              >
                Next <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="px-6 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white font-extrabold text-xs rounded-xl flex items-center gap-2 shadow-sm transition-colors"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4" /> Submit claim
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between border-b border-[#EEF2EE] pb-1.5 gap-3">
      <span className="text-[#5B6B5B] shrink-0">{label}</span>
      <span className="font-bold text-[#1B5E20] text-right break-words">{value}</span>
    </div>
  );
}