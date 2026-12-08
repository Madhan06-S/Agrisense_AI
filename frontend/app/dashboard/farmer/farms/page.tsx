"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  LandPlot,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Trash2,
  Check,
  MapPin,
  FileText,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Wheat,
  Clock,
  X,
  Ruler,
  Eye,
} from "lucide-react";
import { farmBoundaryLatLngs } from "@/components/MapComponent";
import {
  calculatePolygonCentroid,
  isPointInPolygon,
  isPolygonSelfIntersecting,
  calculatePolygonAreaHectares,
  calculateAreaAcres,
  doPolygonsOverlap,
  type FarmerCurrentLocation,
} from "@/lib/spatialUtils";

const MapComponent = dynamic(() => import("@/components/MapComponent"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[520px] bg-surface-2/80 border border-line rounded-lg flex items-center justify-center">
      <span className="text-gold text-sm flex items-center gap-2">
        <LandPlot className="w-5 h-5 animate-spin" /> Loading map...
      </span>
    </div>
  ),
});

const FarmBoundaryMap = dynamic(() => import("@/components/maps/FarmBoundaryMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[420px] bg-surface-2/80 border border-line rounded-lg flex items-center justify-center">
      <span className="text-gold text-sm">Loading map...</span>
    </div>
  ),
});

const queryClient = new QueryClient();

const CROPS = [
  "Rice",
  "Wheat",
  "Cotton",
  "Sugarcane",
  "Maize",
  "Mustard",
  "Soybeans",
  "Groundnut",
  "Pulses",
] as const;

const todayISO = () => new Date().toISOString().split("T")[0];

// A single insured plot larger than this almost always means the map was zoomed
// out too far when the boundary was drawn. Below the minimum the boundary is
// too small to be a field, so the map was zoomed in too far.
const MAX_FARM_HECTARES = 500;
const MIN_FARM_HECTARES = 0.01;

const farmSchema = z.object({
  name: z
    .string()
    .trim()
    .min(
      2,
      "Give the field a short name you will recognise, for example North paddy field"
    )
    .max(80, "Keep the name under 80 characters"),
  crop_type: z.enum(CROPS),
  sowing_date: z
    .string()
    .min(1, "Enter the date you sowed this crop")
    .refine((value) => value <= todayISO(), "The sowing date cannot be in the future"),
  khasra_number: z.string().trim().max(40, "Keep this under 40 characters"),
  insurance_scheme: z.enum(["NONE", "PMFBY", "RWBCIS"]),
  insurance_policy_number: z.string().trim().max(40, "Keep this under 40 characters"),
});

type FarmFormValues = z.infer<typeof farmSchema>;

interface LocationInfo {
  state: string;
  district: string;
  taluka: string;
  village: string;
}

interface NdviRecord {
  acquisition_date?: string;
  ndvi?: number | null;
  cloud_cover?: number | null;
}

interface FarmRecord {
  id: number;
  name: string;
  crop_type: string;
  area_hectares?: number | null;
  khasra_number?: string | null;
  insurance_scheme?: string | null;
  insurance_policy_number?: string | null;
  state?: string | null;
  district?: string | null;
  taluka?: string | null;
  village?: string | null;
  boundary_geojson?: unknown;
  boundary?: unknown;
}

const STEPS = [
  { id: 1, title: "Find your field" },
  { id: 2, title: "Draw the boundary" },
  { id: 3, title: "Crop and details" },
];

const emptyLocation: LocationInfo = {
  state: "",
  district: "",
  taluka: "",
  village: "",
};

function DashboardContent() {
  const client = useQueryClient();
  const [activeStep, setActiveStep] = useState(1);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [insuredFarmLocation, setInsuredFarmLocation] = useState<[number, number] | null>(null);
  const [farmerCurrentLocation, setFarmerCurrentLocation] =
    useState<FarmerCurrentLocation | null>(null);
  const [location, setLocation] = useState<LocationInfo>(emptyLocation);
  const [locationEdited, setLocationEdited] = useState(false);
  const [submittedFarm, setSubmittedFarm] = useState<FarmRecord | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [viewingFarm, setViewingFarm] = useState<FarmRecord | null>(null);
  const [ndviHistory, setNdviHistory] = useState<NdviRecord[]>([]);
  const [ndviLoading, setNdviLoading] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<FarmFormValues>({
    resolver: zodResolver(farmSchema),
    defaultValues: {
      name: "",
      crop_type: "Rice",
      sowing_date: todayISO(),
      khasra_number: "",
      insurance_scheme: "NONE",
      insurance_policy_number: "",
    },
  });

  const scheme = watch("insurance_scheme");

  const { data: farms = [], isLoading: farmsLoading } = useQuery<FarmRecord[]>({
    queryKey: ["farms"],
    queryFn: async () => {
      const token =
        typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const res = await fetch("/api/v1/farms", {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not load your registered farms");
      return res.json();
    },
  });

  const areaHa = calculatePolygonAreaHectares(points);
  const areaAcres = calculateAreaAcres(areaHa);

  // Keep the centre pin inside the outline and update it as the shape changes.
  useEffect(() => {
    if (points.length >= 3) {
      const centroid = calculatePolygonCentroid(points);
      if (!insuredFarmLocation || !isPointInPolygon(insuredFarmLocation, points)) {
        setInsuredFarmLocation(centroid);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points]);

  const isSelfIntersecting = isPolygonSelfIntersecting(points);
  const hasOverlap = farms.some((farm) => {
    const existing = farmBoundaryLatLngs(farm as never);
    return existing.length >= 3 && points.length >= 3 && doPolygonsOverlap(points, existing);
  });
  const isTooLarge = areaHa > MAX_FARM_HECTARES;
  const isTooSmall = areaHa > 0 && areaHa < MIN_FARM_HECTARES;
  const canDraw =
    points.length >= 3 &&
    !isSelfIntersecting &&
    !hasOverlap &&
    areaHa >= MIN_FARM_HECTARES &&
    !isTooLarge;

  const handleLocationSelect = (detected: Partial<LocationInfo>) => {
    if (locationEdited) return;
    setLocation((prev) => ({
      state: detected.state || prev.state,
      district: detected.district || prev.district,
      taluka: detected.taluka || prev.taluka,
      village: detected.village || prev.village,
    }));
  };

  const createFarmMutation = useMutation({
    mutationFn: async (values: FarmFormValues) => {
      const polygonGeoJSON = {
        type: "Polygon",
        coordinates: [[...points, points[0]].map((p) => [p[1], p[0]])],
      };
      const token = localStorage.getItem("access_token");
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch("/api/v1/farms/", {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: values.name.trim(),
          crop_type: values.crop_type,
          sowing_date: values.sowing_date,
          khasra_number: values.khasra_number.trim() || null,
          insurance_scheme:
            values.insurance_scheme === "NONE" ? null : values.insurance_scheme,
          insurance_policy_number: values.insurance_policy_number.trim() || null,
          state: location.state || null,
          district: location.district || null,
          taluka: location.taluka || null,
          village: location.village || null,
          boundary_geojson: polygonGeoJSON,
        }),
      });
      if (!res.ok) {
        let detail = "The farm could not be saved. Please try again.";
        try {
          const body = await res.json();
          if (typeof body?.detail === "string") detail = body.detail;
          else if (Array.isArray(body?.detail) && body.detail[0]?.msg)
            detail = body.detail[0].msg;
        } catch {
          /* keep the default message */
        }
        throw new Error(detail);
      }
      return (await res.json()) as FarmRecord;
    },
    onSuccess: (farm) => {
      setSubmitError(null);
      setSubmittedFarm(farm);
      client.invalidateQueries({ queryKey: ["farms"] });
      setActiveStep(4);
    },
    onError: (error: Error) => setSubmitError(error.message),
  });

  const fetchNdviHistory = async (farmId: number) => {
    setNdviLoading(true);
    try {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`/api/v1/farms/${farmId}/ndvi-history`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setNdviHistory(data);
        // Auto-fetch real satellite readings when none exist yet.
        if (Array.isArray(data) && data.length === 0) {
          refreshSatelliteMutation.mutate(farmId);
        }
      } else {
        setNdviHistory([]);
      }
    } catch {
      setNdviHistory([]);
    } finally {
      setNdviLoading(false);
    }
  };

  useEffect(() => {
    if (viewingFarm) fetchNdviHistory(viewingFarm.id);
    else setNdviHistory([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewingFarm]);

  const refreshSatelliteMutation = useMutation({
    mutationFn: async (farmId: number) => {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`/api/v1/farms/${farmId}/refresh-satellite`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not start satellite refresh");
      return res.json();
    },
    onSuccess: (_data, farmId) => {
      if (viewingFarm?.id === farmId) fetchNdviHistory(farmId);
    },
  });

  const deleteFarmMutation = useMutation({
    mutationFn: async (farmId: number) => {
      const token = localStorage.getItem("access_token");
      const res = await fetch(`/api/v1/farms/${farmId}`, {
        method: "DELETE",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error("Could not delete farm");
    },
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["farms"] });
      setViewingFarm(null);
    },
  });

  const startAgain = () => {
    reset({
      name: "",
      crop_type: "Rice",
      sowing_date: todayISO(),
      khasra_number: "",
      insurance_scheme: "NONE",
      insurance_policy_number: "",
    });
    setPoints([]);
    setInsuredFarmLocation(null);
    setFarmerCurrentLocation(null);
    setLocation(emptyLocation);
    setLocationEdited(false);
    setSubmittedFarm(null);
    setSubmitError(null);
    setActiveStep(1);
  };

  const stepsDone = activeStep > 3 ? 3 : activeStep - 1;
  const mapMode = activeStep === 1 ? "mark" : activeStep === 2 ? "draw" : "view";

  return (
    <div className="min-h-screen font-sans text-cream">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[rgba(8,20,15,0.55)] backdrop-blur-2xl">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard/farmer"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-line text-muted transition-colors hover:border-gold/50 hover:text-gold"
              aria-label="Back to overview"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <span aria-hidden="true" className="h-4 w-px bg-line" />
            <Link
              href="/dashboard/farmer"
              className="flex items-center gap-2.5"
              aria-label="AgriSense AI home"
            >
              <span className="relative grid h-8 w-8 place-items-center rounded-full border border-line">
                <span className="h-2 w-2 rounded-full bg-gold" />
              </span>
              <span className="font-serif text-lg leading-none tracking-tight">
                AgriSense <em className="text-gold">AI</em>
              </span>
            </Link>
            <span className="hidden text-[11px] uppercase tracking-[0.14em] text-muted sm:block">
              My farms
            </span>
          </div>
          <span className="font-mono text-xs text-muted">{farms.length} registered</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6">
        <section className="border-b border-line py-10">
          <p className="ds-label">Farm registry</p>
          <h1 className="mt-3 max-w-[18ch] font-serif text-[clamp(2.2rem,4vw,3.25rem)] leading-[1.06] tracking-[-0.015em] text-balance">
            Register your farm, from <em className="text-gold">anywhere</em>.
          </h1>
          <p className="mt-3 max-w-[58ch] text-[17px] leading-relaxed text-muted">
            Find the field on the map, draw its boundary, then add the crop. You can do this from
            home — you do not need to be standing in the field.
          </p>
        </section>

        <div className="mt-6">
          <ol className="farmer-surface-soft grid grid-cols-3 gap-2 p-2">
            {STEPS.map((step) => {
              const isActive = activeStep === step.id;
              const isDone = activeStep > step.id;
              return (
                <li
                  key={step.id}
                  className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs transition-colors md:text-sm ${
                    isActive ? "bg-goldsoft text-gold" : isDone ? "text-gold" : "text-muted"
                  }`}
                >
                  <span
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-medium ${
                      isDone
                        ? "bg-gold text-bg"
                        : isActive
                        ? "border border-gold/50 text-gold"
                        : "border border-line bg-bg/60 text-muted"
                    }`}
                  >
                    {isDone ? <Check className="w-3 h-3" /> : step.id}
                  </span>
                  <span>{step.title}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-1.5 text-[11px] text-muted">{stepsDone} of 3 completed</p>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="order-first lg:order-last lg:col-span-7">
            <div className="farmer-surface p-3">
              <div className="flex items-center justify-between pb-2">
                <h2 className="flex items-center gap-2 font-serif text-xl text-cream">
                  <MapPin className="w-4 h-4 text-muted" /> Farm on the map
                </h2>
                <span className="text-[11px] text-muted">
                  {points.length > 0 ? `${points.length} boundary points` : "No boundary yet"}
                </span>
              </div>
              <MapComponent
                points={points}
                setPoints={setPoints}
                existingFarms={farms as never}
                onLocationSelect={handleLocationSelect}
                farmerCurrentLocation={farmerCurrentLocation}
                insuredFarmLocation={insuredFarmLocation}
                setInsuredFarmLocation={setInsuredFarmLocation}
                onGpsLocated={setFarmerCurrentLocation}
                mode={mapMode}
                isSelfIntersecting={isSelfIntersecting}
                hasOverlap={hasOverlap}
                activeStep={activeStep}
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-5">
            {activeStep === 1 && (
              <div className="farmer-surface space-y-4 p-5 sm:p-6">
                <div className="border-b border-line pb-3">
                  <p className="ds-label">Step one</p>
                  <h2 className="mt-1.5 font-serif text-2xl text-cream">Find your field</h2>
                </div>
                <ul className="space-y-2 text-sm text-cream">
                  <li className="flex gap-2">
                    <span className="font-bold text-gold">1</span>
                    <span>
                      Type your village, taluka or district in the search box on the map. If it is
                      not found, try the district name or paste coordinates.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-gold">2</span>
                    <span>
                      Zoom in until you can see the field, then tap once inside it. The pin marks
                      the field centre.
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="font-bold text-gold">3</span>
                    <span>
                      If you are at the field, use the crosshair button to centre the map on your
                      location.
                    </span>
                  </li>
                </ul>

                <div className="rounded-lg border border-line bg-black/20 p-3 text-xs">
                  <p className="mb-1 text-[10px] uppercase tracking-[0.12em] text-muted">
                    Detected location
                  </p>
                  {location.village || location.district || location.state ? (
                    <p className="text-cream">
                      {[location.village, location.taluka, location.district, location.state]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  ) : (
                    <p className="text-muted">
                      Not detected yet. Tap the field on the map and the village and district are
                      filled in for you.
                    </p>
                  )}
                  {farmerCurrentLocation?.accuracy && (
                    <p className="pt-1 text-muted">
                      Your GPS position was read with about {farmerCurrentLocation.accuracy} m
                      accuracy.
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!insuredFarmLocation}
                  onClick={() => setActiveStep(2)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-gold py-3 text-sm font-medium text-bg transition-colors hover:bg-cream disabled:opacity-40"
                >
                  {insuredFarmLocation
                    ? "Next: draw the boundary"
                    : "Tap your field on the map to continue"}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {activeStep === 2 && (
              <div className="farmer-surface space-y-4 p-5 sm:p-6">
                <div className="border-b border-line pb-3">
                  <p className="ds-label">Step two</p>
                  <h2 className="mt-1.5 font-serif text-2xl text-cream">Draw the boundary</h2>
                </div>
                <p className="text-sm text-cream">
                  Tap each corner of the field, one after another, until you are back at the start.
                  Drag a corner to move it. Tap a corner again to remove it.
                </p>

                <div className="flex items-end justify-between rounded-lg border border-line bg-black/20 p-3">
                  <div>
                    <p className="ds-label">Field area</p>
                    <p className="mt-1 font-mono text-3xl text-gold">
                      {areaHa > 0 ? areaHa.toFixed(2) : "-"}{" "}
                      <span className="text-sm font-medium text-muted">hectares</span>
                    </p>
                    <p className="text-xs text-muted">
                      {areaHa > 0 ? `${areaAcres} acres` : "Draw at least 3 corners"}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPoints(points.slice(0, -1))}
                      disabled={points.length === 0}
                      className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs text-cream transition-colors hover:border-muted hover:bg-surface disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Undo
                    </button>
                    <button
                      type="button"
                      onClick={() => setPoints([])}
                      disabled={points.length === 0}
                      className="inline-flex items-center gap-1 rounded-full border border-problem/30 bg-problem/10 px-3 py-1.5 text-xs text-problem transition-colors hover:border-problem/60 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Clear
                    </button>
                  </div>
                </div>

                {points.length > 0 && points.length < 3 && (
                  <p className="rounded-lg border border-gold/30 bg-goldsoft p-2.5 text-xs text-gold">
                    Add {3 - points.length} more corner{3 - points.length === 1 ? "" : "s"}.
                  </p>
                )}

                {isSelfIntersecting && (
                  <p className="flex items-start gap-2 rounded-lg border border-problem/30 bg-problem/10 p-2.5 text-xs text-problem">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    Two boundary lines cross each other. Move or remove a corner so the outline
                    does not fold over itself.
                  </p>
                )}

                {isTooSmall && (
                  <p className="flex items-start gap-2 rounded-lg border border-problem/30 bg-problem/10 p-2.5 text-xs text-problem">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    This boundary is only {areaHa.toFixed(2)} hectares, which is too small for a
                    field. Zoom out a little and draw the whole plot.
                  </p>
                )}

                {isTooLarge && (
                  <p className="flex items-start gap-2 rounded-lg border border-problem/30 bg-problem/10 p-2.5 text-xs text-problem">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    This boundary covers {areaHa.toFixed(2)} hectares, which is larger than a
                    single plot can be. Zoom in on the map until the field fills the screen, then
                    draw it again.
                  </p>
                )}

                {hasOverlap && (
                  <p className="flex items-start gap-2 rounded-lg border border-problem/30 bg-problem/10 p-2.5 text-xs text-problem">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    This boundary overlaps a field you have already registered. Adjust the outline,
                    or check whether you are registering the same plot twice.
                  </p>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveStep(1)}
                    className="flex items-center gap-1 rounded-lg border border-line bg-surface px-4 py-2.5 font-semibold text-cream hover:bg-bg"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="button"
                    disabled={!canDraw}
                    onClick={() => setActiveStep(3)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gold py-2.5 font-semibold text-bg hover:bg-cream disabled:opacity-40"
                  >
                    Next: crop and details <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {activeStep === 3 && (
              <form
                onSubmit={handleSubmit((values) => createFarmMutation.mutate(values))}
                className="farmer-surface space-y-4 p-5"
              >
                <h2 className="border-b border-line pb-3 font-serif text-2xl text-cream">
                  Step 3. Crop and details
                </h2>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg border border-line p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                      Area
                    </p>
                    <p className="text-sm font-bold text-gold">
                      {areaHa.toFixed(2)} ha{" "}
                      <span className="font-normal text-muted">({areaAcres} acres)</span>
                    </p>
                  </div>
                  <div className="rounded-lg border border-line p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">
                      Boundary
                    </p>
                    <p className="flex items-center gap-1 text-sm font-semibold text-gold">
                      <Check className="w-3.5 h-3.5" /> {points.length} corners
                    </p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="farm-name"
                    className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                  >
                    Farm name
                  </label>
                  <input
                    id="farm-name"
                    {...register("name")}
                    placeholder="For example: North paddy field"
                    className="w-full rounded-lg border border-line bg-black/25 px-3 py-2 text-sm text-cream focus:border-gold/60 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-muted">
                    Any name you recognise this plot by.
                  </p>
                  {errors.name && (
                    <p className="mt-1 text-xs text-problem">{errors.name.message}</p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="farm-crop"
                      className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                    >
                      Crop grown
                    </label>
                    <select
                      id="farm-crop"
                      {...register("crop_type")}
                      className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-cream focus:border-gold/60 focus:outline-none"
                    >
                      {CROPS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="farm-sowing"
                      className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                    >
                      Sowing date
                    </label>
                    <input
                      id="farm-sowing"
                      type="date"
                      max={todayISO()}
                      {...register("sowing_date")}
                      className="w-full rounded-lg border border-line bg-black/25 px-3 py-2 text-sm text-cream focus:border-gold/60 focus:outline-none"
                    />
                    {errors.sowing_date && (
                      <p className="mt-1 text-xs text-problem">{errors.sowing_date.message}</p>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="farm-khasra"
                    className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                  >
                    Land record number{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <input
                    id="farm-khasra"
                    {...register("khasra_number")}
                    placeholder="Khasra, survey or patta number"
                    className="w-full rounded-lg border border-line bg-black/25 px-3 py-2 font-mono text-sm text-cream focus:border-gold/60 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-muted">
                    The number printed on your land document. Leave it blank if the document is
                    not with you, an officer can add it during verification.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="farm-scheme"
                    className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                  >
                    Insurance scheme{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>
                  <select
                    id="farm-scheme"
                    {...register("insurance_scheme")}
                    className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-cream focus:border-gold/60 focus:outline-none"
                  >
                    <option value="NONE">Not enrolled yet</option>
                    <option value="PMFBY">PMFBY - Pradhan Mantri Fasal Bima Yojana</option>
                    <option value="RWBCIS">
                      RWBCIS - Restructured Weather Based Crop Insurance
                    </option>
                  </select>
                  <p className="mt-1 text-[11px] text-muted">
                    {scheme === "PMFBY"
                      ? "Covers yield loss from non-preventable natural risks for the notified crop, as defined in the scheme."
                      : scheme === "RWBCIS"
                      ? "Pays when a weather index for the area, such as rainfall or temperature, crosses the notified trigger."
                      : "You can register the plot now and enrol in a scheme later."}
                  </p>
                </div>

                {scheme !== "NONE" && (
                  <div>
                    <label
                      htmlFor="farm-policy"
                      className="mb-1.5 block text-[11px] uppercase tracking-[0.1em] text-muted"
                    >
                      Policy number{" "}
                      <span className="font-normal text-muted">(optional)</span>
                    </label>
                    <input
                      id="farm-policy"
                      {...register("insurance_policy_number")}
                      placeholder="From your policy document"
                      className="w-full rounded-lg border border-line bg-black/25 px-3 py-2 font-mono text-sm text-cream focus:border-gold/60 focus:outline-none"
                    />
                  </div>
                )}

                <div className="rounded-lg border border-line p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-[0.1em] text-muted">
                      Village and district
                    </p>
                    <button
                      type="button"
                      onClick={() => setLocationEdited((v) => !v)}
                      className="text-xs text-gold hover:underline"
                    >
                      {locationEdited ? "Done" : "Correct it"}
                    </button>
                  </div>
                  {locationEdited ? (
                    <div className="grid grid-cols-2 gap-2 pt-2">
                      {(
                        [
                          ["village", "Village"],
                          ["taluka", "Taluka"],
                          ["district", "District"],
                          ["state", "State"],
                        ] as const
                      ).map(([key, label]) => (
                        <div key={key}>
                          <label className="mb-0.5 block text-[11px] text-muted">{label}</label>
                          <input
                            value={location[key]}
                            onChange={(e) =>
                              setLocation({ ...location, [key]: e.target.value })
                            }
                            className="w-full rounded-lg border border-line bg-black/25 px-2 py-1.5 text-xs text-cream"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="pt-1 text-xs text-cream">
                      {[location.village, location.taluka, location.district, location.state]
                        .filter(Boolean)
                        .join(", ") ||
                        "Not detected from the map. Use 'Correct it' to type the location."}
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-line bg-black/20 p-3 text-[11px] text-muted">
                  The boundary you drew is saved as the farm location. Land ownership is verified
                  separately against official land records, so the farm is marked pending until
                  that check is done.
                </div>

                {submitError && (
                  <p className="flex items-start gap-2 rounded-lg border border-problem/30 bg-problem/10 p-2.5 text-xs text-problem">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {submitError}
                  </p>
                )}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setActiveStep(2)}
                    className="flex items-center gap-1 rounded-lg border border-line bg-surface px-4 py-2.5 font-semibold text-cream hover:bg-bg"
                  >
                    <ArrowLeft className="w-4 h-4" /> Back
                  </button>
                  <button
                    type="submit"
                    disabled={createFarmMutation.isPending || !canDraw}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gold py-2.5 font-semibold text-bg hover:bg-cream disabled:opacity-40"
                  >
                    {createFarmMutation.isPending ? (
                      "Saving..."
                    ) : (
                      <>
                        <Check className="w-4 h-4" /> Register farm
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}

            {activeStep === 4 && submittedFarm && (
              <div className="farmer-surface space-y-4 p-5 sm:p-6">
                <div className="flex items-start gap-3 border-b border-line pb-3">
                  <CheckCircle2 className="w-8 h-8 shrink-0 text-gold" />
                  <div>
                    <h2 className="font-serif text-2xl text-cream">Farm registered</h2>
                    <p className="text-xs text-muted">
                      Farm #{submittedFarm.id} is saved. Satellite monitoring for this boundary
                      starts with the next imagery update.
                    </p>
                  </div>
                </div>
                <dl className="divide-y divide-[var(--border)] text-sm">
                  <div className="flex justify-between py-2">
                    <dt className="text-muted">Name</dt>
                    <dd className="font-medium text-cream">{submittedFarm.name}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-muted">Crop</dt>
                    <dd className="text-cream">{submittedFarm.crop_type}</dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-muted">Area</dt>
                    <dd className="font-medium text-gold">
                      {(submittedFarm.area_hectares ?? 0).toFixed(2)} ha (
                      {calculateAreaAcres(submittedFarm.area_hectares || 0)} acres)
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-muted">Location</dt>
                    <dd className="text-right text-gold">
                      {[submittedFarm.village, submittedFarm.district, submittedFarm.state]
                        .filter(Boolean)
                        .join(", ") || "Saved from map boundary"}
                    </dd>
                  </div>
                  <div className="flex justify-between py-2">
                    <dt className="text-muted">Land record</dt>
                    <dd className="font-mono text-gold">
                      {submittedFarm.khasra_number || "Not provided"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2">
                    <dt className="text-muted">Verification</dt>
                    <dd className="flex items-center gap-1 rounded-lg border border-gold/30 bg-goldsoft px-2 py-0.5 text-xs font-semibold text-gold">
                      <Clock className="w-3 h-3" /> Pending official check
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <button
                    type="button"
                    onClick={() => setViewingFarm(submittedFarm)}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-gold/60 bg-surface px-4 py-2.5 font-semibold text-gold hover:bg-bg"
                  >
                    <Eye className="w-4 h-4" /> View boundary
                  </button>
                  <button
                    type="button"
                    onClick={startAgain}
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-gold px-4 py-2.5 font-semibold text-bg hover:bg-cream"
                  >
                    <RotateCcw className="w-4 h-4" /> Register another farm
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-12 space-y-4">
          <h2 className="flex items-center gap-2 font-serif text-2xl text-cream">
            <Wheat className="w-5 h-5 text-gold" /> Your registered farms ({farms.length})
          </h2>
          {farmsLoading && <p className="text-sm text-muted">Loading your farms...</p>}
          {!farmsLoading && farms.length === 0 && (
            <div className="farmer-surface space-y-1 p-6 text-center">
              <p className="font-serif text-xl text-cream">No farm registered yet</p>
              <p className="text-xs text-muted">
                Use the steps above to register your first plot, then satellite monitoring and claim
                filing become available for it.
              </p>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {farms.map((farm) => {
              const hasBoundary = farmBoundaryLatLngs(farm as never).length >= 3;
              return (
                <div
                  key={farm.id}
                  className="farmer-surface flex flex-col justify-between space-y-3 p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="flex items-center gap-2 text-[15px] text-cream">
                        <Wheat className="w-4 h-4 text-gold" /> {farm.name}
                      </h3>
                      <span className="shrink-0 rounded-lg border border-gold/30 bg-goldsoft px-2 py-0.5 text-[11px] font-semibold text-gold">
                        {farm.crop_type}
                      </span>
                    </div>
                    <div className="space-y-1 text-xs text-cream">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-muted" />
                        {[farm.village, farm.district, farm.state].filter(Boolean).join(", ") ||
                          (hasBoundary ? "Location not recorded" : "No boundary stored")}
                      </p>
                      <p className="flex items-center gap-1.5">
                        <Ruler className="h-3.5 w-3.5 shrink-0 text-muted" />
                        {farm.area_hectares != null ? farm.area_hectares.toFixed(2) : "-"} ha (
                        {calculateAreaAcres(farm.area_hectares || 0)} acres)
                      </p>
                      <p className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-muted" />
                        Land record:{" "}
                        <span className="font-mono">{farm.khasra_number || "Not provided"}</span>
                      </p>
                      {farm.insurance_policy_number && (
                        <p className="flex items-center gap-1.5">
                          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-muted" />
                          Policy: <span className="font-mono">{farm.insurance_policy_number}</span>
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-gold/30 bg-goldsoft px-2 py-0.5 text-[11px] font-semibold text-gold">
                      <Clock className="w-3 h-3" /> Pending official verification
                    </span>
                  </div>

                  <div className="flex gap-2 border-t border-line pt-2">
                    <button
                      type="button"
                      onClick={() => refreshSatelliteMutation.mutate(farm.id)}
                      disabled={refreshSatelliteMutation.isPending}
                      className="flex items-center justify-center gap-1 rounded-lg border border-line bg-surface px-2 py-2 text-xs font-semibold text-cream hover:bg-bg disabled:opacity-40"
                      title="Fetch latest satellite NDVI"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!hasBoundary}
                      onClick={() => setViewingFarm(farm)}
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-surface py-2 text-xs font-semibold text-cream hover:bg-bg disabled:opacity-40"
                    >
                      <Eye className="w-3.5 h-3.5" /> View boundary
                    </button>
                    <Link
                      href="/dashboard/farmer/claims/new"
                      className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-gold/60 bg-surface py-2 text-xs font-semibold text-gold hover:bg-bg"
                    >
                      File a claim
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        deleteFarmMutation.mutate(farm.id, {
                          onSuccess: () => setViewingFarm(null),
                        })
                      }
                      disabled={deleteFarmMutation.isPending}
                      className="flex items-center justify-center gap-1 rounded-lg border border-problem/30 bg-problem/10 px-2 py-2 text-xs font-semibold text-problem hover:bg-problem/20 disabled:opacity-40"
                      title="Delete this farm"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {viewingFarm && (
          <div className="fixed inset-0 z-[5000] flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-4xl overflow-hidden rounded-lg border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line p-4">
                <div>
                  <h3 className="flex items-center gap-2 text-[15px] text-cream">
                    <LandPlot className="w-4 h-4 text-muted" /> {viewingFarm.name}
                  </h3>
                  <p className="text-xs text-muted">
                    {viewingFarm.crop_type} ·{" "}
                    {viewingFarm.area_hectares != null
                      ? viewingFarm.area_hectares.toFixed(2)
                      : "-"}{" "}
                    ha ·{" "}
                    {[viewingFarm.village, viewingFarm.district].filter(Boolean).join(", ") ||
                      "Location from boundary"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingFarm(null)}
                  className="rounded-lg p-2 text-muted hover:bg-bg"
                  aria-label="Close the map"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3">
                <FarmBoundaryMap
                  boundary={(viewingFarm.boundary_geojson || viewingFarm.boundary) as never}
                  height={440}
                />
                <p className="pt-2 text-[11px] text-muted">
                  Latest satellite imagery, refreshed continuously by Esri. Scale bar in metres.
                  The green outline is the boundary you registered.
                </p>

                <div className="space-y-2 border-t border-line pt-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] uppercase tracking-[0.1em] text-muted">
                      NDVI history (Sentinel-2)
                    </p>
                    <button
                      type="button"
                      onClick={() => refreshSatelliteMutation.mutate(viewingFarm.id)}
                      disabled={refreshSatelliteMutation.isPending}
                      className="text-xs text-gold hover:underline disabled:opacity-40"
                    >
                      {refreshSatelliteMutation.isPending ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>
                  {ndviLoading && <p className="text-xs text-muted">Loading readings...</p>}
                  {!ndviLoading && ndviHistory.length === 0 && (
                    <p className="text-xs text-muted">
                      No satellite readings yet. Tap Refresh to fetch.
                    </p>
                  )}
                  {!ndviLoading && ndviHistory.length > 0 && (
                    <div className="max-h-40 overflow-y-auto rounded-lg border border-line">
                      <table className="w-full text-xs">
                        <thead className="bg-bg text-muted">
                          <tr>
                            <th className="px-2 py-1 text-left">Date</th>
                            <th className="px-2 py-1 text-left">NDVI</th>
                            <th className="px-2 py-1 text-left">Cloud %</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ndviHistory.map((r, idx) => (
                            <tr key={idx} className="border-t border-line">
                              <td className="px-2 py-1">{r.acquisition_date}</td>
                              <td className="px-2 py-1 font-mono">
                                {r.ndvi != null ? Number(r.ndvi).toFixed(3) : "-"}
                              </td>
                              <td className="px-2 py-1">
                                {r.cloud_cover != null ? Number(r.cloud_cover).toFixed(1) : "-"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function FarmerFarmsPage() {
  return (
    <QueryClientProvider client={queryClient}>
      <DashboardContent />
    </QueryClientProvider>
  );
}
