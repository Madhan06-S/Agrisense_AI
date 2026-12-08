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
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted" />
      </div>
    );
  }

  return (
    <div className="min-h-screen text-cream">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(8,20,15,0.55)] backdrop-blur-2xl">
        <div className="mx-auto flex min-h-16 max-w-[900px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard/farmer/claims"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-gold/50 hover:text-gold"
              aria-label="Back to claims"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-line" />
            <Link href="/dashboard/farmer" className="flex items-center gap-2.5" aria-label="AgriSense AI home">
              <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line">
                <span className="h-2 w-2 rounded-full bg-gold" />
              </span>
              <span className="font-serif text-lg leading-none tracking-tight">
                AgriSense <em className="text-gold">AI</em>
              </span>
            </Link>
            <span className="hidden text-[11px] uppercase tracking-[0.14em] text-muted sm:block">
              New claim
            </span>
          </div>
          <span className="font-mono text-xs text-muted">Step {step} / 4</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[900px] flex-1 space-y-6 px-4 py-8 pb-16 sm:px-6">
        <div className="border-b border-line pb-8">
          <p className="ds-label">Claim intake</p>
          <h1 className="mt-3 max-w-[18ch] font-serif text-[clamp(2.2rem,4vw,3.25rem)] leading-[1.06] tracking-[-0.015em] text-balance">
            Tell us what happened to your <em className="text-gold">crop</em>.
          </h1>
          <p className="mt-3 max-w-[52ch] text-[17px] leading-relaxed text-muted">
            Four short steps. Two photos. An officer checks the evidence before any money moves.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface p-2 sm:grid-cols-4">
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
                className={`rounded-lg p-2.5 text-left transition-all ${
                  isCurrent
                    ? "bg-gold text-bg"
                    : isCompleted
                    ? "bg-surface-2 text-cream hover:bg-goldsoft"
                    : "text-muted"
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] uppercase tracking-[0.08em] opacity-80">
                  {isCompleted ? <Check className="h-3 w-3 text-gold" /> : null}
                  <span>Step {id}</span>
                </div>
                <div className={isCurrent ? "text-sm font-medium" : "text-xs"}>{label}</div>
              </button>
            );
          })}
        </div>

        <div className="space-y-6 rounded-xl border border-line bg-surface p-6">
          {step === 1 && (
            <div className="space-y-4">
              <div>
                <p className="ds-label">Step one</p>
                <h2 className="mt-2 font-serif text-2xl text-cream">Select the insured farm</h2>
                <p className="mt-1 text-sm text-muted">Choose the farm parcel that suffered the loss.</p>
              </div>

              {farms.length === 0 ? (
                <div className="text-center py-8 border border-dashed border-line rounded-xl">
                  <p className="text-sm text-muted">No farms registered yet.</p>
                  <Link href="/dashboard/farmer/farms" className="text-sm text-gold underline mt-1 inline-block">
                    Register a farm first
                  </Link>
                </div>
              ) : (
                <div className="space-y-3">
                  {farms.map((farm) => (
                    <div
                      key={farm.id}
                      onClick={() => handleSelectFarm(farm)}
                      className={`cursor-pointer rounded-xl border p-4 transition-all ${
                        formData.farm_id === String(farm.id)
                          ? "border-gold/60 bg-goldsoft"
                          : "border-line bg-surface hover:border-gold/60"
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className="p-2.5 bg-goldsoft border border-gold/30 rounded-lg text-gold">
                            <MapPin className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="font-serif text-lg text-cream">{farm.name}</p>
                            <p className="text-xs text-muted">
                              {farm.crop_type}
                              {farm.area_hectares ? ` - ${farm.area_hectares.toFixed(2)} ha` : ""}
                              {farm.village ? ` - ${farm.village}` : ""}
                              {farm.district ? `, ${farm.district}` : ""}
                            </p>
                            <p className="text-xs text-muted">
                              Policy: {farm.insurance_policy_number || "Not issued"}
                            </p>
                          </div>
                        </div>
                        {formData.farm_id === String(farm.id) && (
                          <CheckCircle className="w-6 h-6 text-gold" />
                        )}
                      </div>
                      {formData.farm_id === String(farm.id) && farm.boundary && (
                        <p className="mt-3 pt-3 border-t border-line text-xs text-cream">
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
                <p className="ds-label">Step two</p>
                <h2 className="mt-2 font-serif text-2xl text-cream">What happened</h2>
                <p className="mt-1 text-sm text-muted">Select the cause of damage and describe the loss.</p>
              </div>

              <div className="space-y-3">
                <p className="ds-label">What damaged the crop?</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {DAMAGE_TYPES.map((type) => (
                    <div
                      key={type.id}
                      onClick={() => setFormData(prev => ({ ...prev, claim_type: type.id }))}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3.5 transition-all ${
                        formData.claim_type === type.id
                          ? "border-gold/60 bg-goldsoft"
                          : "border-line bg-surface hover:border-gold/60"
                      }`}
                    >
                      <div className="text-muted">{type.icon}</div>
                      <span className="text-sm text-cream">{type.label}</span>
                      {formData.claim_type === type.id && (
                        <CheckCircle className="w-5 h-5 text-gold ml-auto" />
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted">
                  When did you first notice the damage? <span className="text-muted">(optional)</span>
                </label>
                <input
                  type="date"
                  value={formData.loss_date}
                  onChange={(e) => setFormData(prev => ({ ...prev, loss_date: e.target.value }))}
                  className="w-full px-4 py-2.5 bg-surface border border-line rounded-xl focus:outline-none focus:border-gold/60 text-sm text-cream"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted">
                  Describe the damage <span className="text-muted">(optional)</span>
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  placeholder="Extent of damage, affected crop stage, area affected, etc."
                  rows={4}
                  className="w-full px-4 py-2.5 bg-surface border border-line rounded-xl focus:outline-none focus:border-gold/60 text-sm text-cream placeholder:text-muted"
                />
              </div>

              <div className="p-3 bg-bg border border-line rounded-xl text-xs text-muted flex items-start gap-2">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Claims are assessed using satellite imagery, weather records and your photos. The more detail you give, the faster the review.</span>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div>
                <p className="ds-label">Step three</p>
                <h2 className="mt-2 font-serif text-2xl text-cream">Damage evidence</h2>
                <p className="mt-1 text-sm text-muted">Upload clear photos of the damaged crop. At least one verified photo is required.</p>
              </div>

              {uploadError && (
                <div className="p-3 bg-problem/10 border border-problem/30 rounded-xl text-xs text-problem font-medium">
                  {uploadError}
                </div>
              )}

              {formData.images.length < 5 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-gold/40 bg-goldsoft p-3 text-xs text-gold transition-colors hover:border-gold/70">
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

                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-cream transition-colors hover:border-gold/40">
                    <Images className="w-4 h-4 text-muted" />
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
                <div className="p-3 bg-surface-2 border border-line rounded-xl text-xs text-cream flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-cream" />
                  <span>Running authenticity check (location, freshness, camera)...</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {previewUrls.map((url, idx) => {
                  const ver = photoVerifications[idx];
                  return (
                    <div key={idx} className="relative rounded-xl border border-line overflow-hidden bg-surface p-2 flex gap-3 items-center">
                      <div className="w-20 h-20 rounded-lg overflow-hidden border border-line flex-shrink-0 relative">
                        <img src={url} alt="" className="w-full h-full object-cover" />
                      </div>

                      <div className="flex-1 text-xs space-y-1">
                        {ver?.verified ? (
                          <div className="bg-ok/10 border border-ok/30 text-ok px-2 py-1 rounded font-bold flex items-center gap-1">
                            <CheckCircle className="w-3.5 h-3.5 text-ok" />
                            <span>Verified</span>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {ver?.flags && ver.flags.length > 0 ? ver.flags.map((flag, fIdx) => (
                              <div key={fIdx} className="bg-goldsoft border border-gold/30 text-gold px-2 py-0.5 rounded font-medium text-[11px] flex items-center gap-1">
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
                              <div className="bg-goldsoft text-gold px-2 py-0.5 rounded text-[11px] flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" /> Verification pending
                              </div>
                            )}
                          </div>
                        )}

                        {ver?.camera_model && (
                          <p className="text-[10px] text-muted">Device: {ver.camera_model}</p>
                        )}
                      </div>

                      <button
                        onClick={() => removeImage(idx)}
                        className="w-6 h-6 bg-surface-2 hover:bg-problem/10 text-muted hover:text-problem rounded-full flex items-center justify-center transition flex-shrink-0"
                        aria-label="Remove photo"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {formData.images.length > 0 && verifiedPhotosCount === 0 && (
                <div className="p-3 bg-goldsoft border border-gold/30 rounded-xl text-xs text-gold font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-gold" />
                  <span>At least one photo must be verified before you can submit.</span>
                </div>
              )}

              <p className="text-xs text-muted">
                Verified: {verifiedPhotosCount}/{formData.images.length}
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              <div>
                <p className="ds-label">Step four</p>
                <h2 className="mt-2 font-serif text-2xl text-cream">Review and submit</h2>
                <p className="mt-1 text-sm text-muted">Check the details before sending the claim.</p>
              </div>

              <div className="bg-bg border border-line rounded-xl p-4 space-y-3 text-xs">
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
            <div className="p-3 bg-problem/10 border border-problem/30 rounded-xl text-xs text-problem font-medium">
              {submitError}
            </div>
          )}

          <div className="flex justify-between pt-4 border-t border-line">
            {step > 1 ? (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="inline-flex items-center gap-1.5 rounded-full border border-line px-4 py-2.5 text-xs text-cream transition-colors hover:border-muted hover:bg-surface-2"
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
                className="inline-flex items-center gap-2 rounded-full bg-gold px-5 py-2.5 text-sm font-medium text-bg transition-colors hover:bg-cream disabled:opacity-40"
              >
                Next <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-full bg-gold px-6 py-2.5 text-sm font-medium text-bg transition-colors hover:bg-cream disabled:opacity-40"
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
    <div className="flex justify-between border-b border-line pb-1.5 gap-3">
      <span className="text-muted shrink-0">{label}</span>
      <span className="font-bold text-gold text-right break-words">{value}</span>
    </div>
  );
}