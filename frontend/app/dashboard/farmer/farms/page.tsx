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
import {
  Farm,
  FarmBoundaryGeoJSON,
  farmBoundaryLatLngs,
} from "@/components/MapComponent";
import {
  calculatePolygonCentroid,
  isPointInPolygon,
  isPolygonSelfIntersecting,
  calculatePolygonAreaHectares,
  calculateAreaAcres,
  doPolygonsOverlap,
  FarmerCurrentLocation,
} from "@/lib/spatialUtils";

const MapComponent = dynamic(() => import("@/components/MapComponent"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[520px] bg-slate-100 border border-[#E5EBE3] rounded-md flex items-center justify-center">
      <span className="text-[#1B5E20] text-sm flex items-center gap-2">
        <LandPlot className="w-5 h-5 animate-spin" /> Loading map...
      </span>
    </div>
  ),
});

const FarmBoundaryMap = dynamic(() => import("@/components/maps/FarmBoundaryMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[420px] bg-slate-100 border border-[#E5EBE3] rounded-md flex items-center justify-center">
      <span className="text-[#1B5E20] text-sm">Loading map...</span>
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
    .min(2, "Give the field a short name you will recognise, for example North paddy field")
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

type FarmFormData = z.infer<typeof farmSchema>;

const STEPS = [
  { id: 1, title: "Find your field" },
  { id: 2, title: "Draw the boundary" },
  { id: 3, title: "Crop and details" },
] as const;

const emptyLocation = { state: "", district: "", taluka: "", village: "" };

function DashboardContent() {
  const client = useQueryClient();

  const [activeStep, setActiveStep] = useState<number>(1);
  const [points, setPoints] = useState<[number, number][]>([]);
  const [insuredFarmLocation, setInsuredFarmLocation] = useState<[number, number] | null>(null);
  const [farmerCurrentLocation, setFarmerCurrentLocation] = useState<FarmerCurrentLocation | null>(null);
  const [location, setLocation] = useState(emptyLocation);
  const [locationEdited, setLocationEdited] = useState(false);
  const [submittedFarm, setSubmittedFarm] = useState<Farm | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [viewingFarm, setViewingFarm] = useState<Farm | null>(null);
  const [ndviHistory, setNdviHistory] = useState<any[]>([]);
  const [ndviLoading, setNdviLoading] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<FarmFormData>({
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

  const { data: farms = [], isLoading: farmsLoading } = useQuery<Farm[]>({
    queryKey: ["farms"],
    queryFn: async () => {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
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
  }, [points]); // eslint-disable-line react-hooks/exhaustive-deps

  const isSelfIntersecting = isPolygonSelfIntersecting(points);
  const hasOverlap = farms.some((farm) => {
    const existing = farmBoundaryLatLngs(farm);
    return existing.length >= 3 && points.length >= 3 && doPolygonsOverlap(points, existing);
  });

  const isTooLarge = areaHa > MAX_FARM_HECTARES;
  const isTooSmall = areaHa > 0 && areaHa < MIN_FARM_HECTARES;
  const canDraw =
    points.length >= 3 && !isSelfIntersecting && !hasOverlap && areaHa >= MIN_FARM_HECTARES && !isTooLarge;

  const handleLocationSelect = (detected: {
    state: string;
    district: string;
    taluka: string;
    village: string;
  }) => {
    if (locationEdited) return;
    setLocation((prev) => ({
      state: detected.state || prev.state,
      district: detected.district || prev.district,
      taluka: detected.taluka || prev.taluka,
      village: detected.village || prev.village,
    }));
  };

  const createFarmMutation = useMutation({
    mutationFn: async (values: FarmFormData) => {
      const polygonGeoJSON: FarmBoundaryGeoJSON = {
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
          insurance_scheme: values.insurance_scheme === "NONE" ? null : values.insurance_scheme,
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
          else if (Array.isArray(body?.detail) && body.detail[0]?.msg) detail = body.detail[0].msg;
        } catch {
          /* keep the default message */
        }
        throw new Error(detail);
      }

      return (await res.json()) as Farm;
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
    <div className="min-h-screen bg-[#F7F9F5] text-[#374151] p-4 md:p-8 space-y-8">
      <div className="max-w-7xl mx-auto border-b border-[#E5EBE3] pb-6">
        <h1 className="text-2xl md:text-3xl font-bold text-[#1B5E20] flex items-center gap-3">
          <LandPlot className="w-8 h-8 text-[#5B6B5B]" /> Register your farm
        </h1>
        <p className="text-[#5B6B5B] text-sm mt-1">
          Three steps: find the field on the map, draw its boundary, then add the crop. You can do this from home, you do
          not need to be standing in the field.
        </p>
      </div>

      {/* Progress */}
      <div className="max-w-7xl mx-auto">
        <ol className="grid grid-cols-3 gap-2 bg-white border border-[#E5EBE3] rounded-md p-3">
          {STEPS.map((step) => {
            const isActive = activeStep === step.id;
            const isDone = activeStep > step.id;
            return (
              <li
                key={step.id}
                className={`flex items-center gap-2 px-2 py-1.5 rounded-md text-xs md:text-sm ${
                  isActive
                    ? "bg-[#E8F5E9] border border-[#2E7D32] text-[#1B5E20] font-semibold"
                    : isDone
                    ? "text-[#1B5E20]"
                    : "text-[#5B6B5B]"
                }`}
              >
                <span
                  className={`w-5 h-5 shrink-0 rounded-md flex items-center justify-center text-[11px] font-bold ${
                    isDone
                      ? "bg-[#2E7D32] text-white"
                      : isActive
                      ? "bg-white border border-[#2E7D32] text-[#1B5E20]"
                      : "bg-[#F7F9F5] border border-[#E5EBE3] text-[#5B6B5B]"
                  }`}
                >
                  {isDone ? <Check className="w-3 h-3" /> : step.id}
                </span>
                <span>{step.title}</span>
              </li>
            );
          })}
        </ol>
        <p className="text-[11px] text-[#5B6B5B] mt-1.5">{stepsDone} of 3 completed</p>
      </div>

      <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Map first on small screens, right column on desktop */}
        <div className="order-first lg:order-last lg:col-span-7">
          <div className="bg-white border border-[#E5EBE3] rounded-md p-3">
            <div className="flex items-center justify-between pb-2">
              <h2 className="text-sm font-semibold text-[#1B5E20] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#5B6B5B]" /> Farm on the map
              </h2>
              <span className="text-[11px] text-[#5B6B5B]">
                {points.length > 0 ? `${points.length} boundary points` : "No boundary yet"}
              </span>
            </div>
            <MapComponent
              points={points}
              setPoints={setPoints}
              existingFarms={farms}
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

        <div className="lg:col-span-5 space-y-4">
          {/* STEP 1 */}
          {activeStep === 1 && (
            <div className="bg-white border border-[#E5EBE3] rounded-md p-5 space-y-4">
              <h2 className="text-lg font-semibold text-[#1B5E20] border-b border-[#E5EBE3] pb-2">
                Step 1. Find your field
              </h2>

              <ul className="text-sm text-[#374151] space-y-2">
                <li className="flex gap-2">
                  <span className="text-[#2E7D32] font-bold">1</span>
                  <span>Type your village, taluka or district in the search box on the map. If it is not found, try the district name or paste coordinates.</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-[#2E7D32] font-bold">2</span>
                  <span>Zoom in until you can see the field, then tap once inside it. The pin marks the field centre.</span>
                </li>
                <li className="flex gap-2">
                  <span className="text-[#2E7D32] font-bold">3</span>
                  <span>If you are at the field, use the crosshair button to centre the map on your location.</span>
                </li>
              </ul>

              <div className="border border-[#E5EBE3] rounded-md p-3 text-xs">
                <p className="font-semibold text-[#1B5E20] pb-1">Detected location</p>
                {location.village || location.district || location.state ? (
                  <p className="text-[#374151]">
                    {[location.village, location.taluka, location.district, location.state].filter(Boolean).join(", ")}
                  </p>
                ) : (
                  <p className="text-[#5B6B5B]">
                    Not detected yet. Tap the field on the map and the village and district are filled in for you.
                  </p>
                )}
                {farmerCurrentLocation?.accuracy && (
                  <p className="text-[#5B6B5B] pt-1">
                    Your GPS position was read with about {farmerCurrentLocation.accuracy} m accuracy.
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!insuredFarmLocation}
                onClick={() => setActiveStep(2)}
                className="w-full py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white font-semibold rounded-md transition flex items-center justify-center gap-2"
              >
                {insuredFarmLocation ? "Next: draw the boundary" : "Tap your field on the map to continue"}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* STEP 2 */}
          {activeStep === 2 && (
            <div className="bg-white border border-[#E5EBE3] rounded-md p-5 space-y-4">
              <h2 className="text-lg font-semibold text-[#1B5E20] border-b border-[#E5EBE3] pb-2">
                Step 2. Draw the boundary
              </h2>

              <p className="text-sm text-[#374151]">
                Tap each corner of the field, one after another, until you are back at the start. Drag a corner to move it.
                Tap a corner again to remove it.
              </p>

              <div className="flex items-end justify-between bg-[#F7F9F5] border border-[#E5EBE3] rounded-md p-3">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-[#5B6B5B] font-semibold">Field area</p>
                  <p className="text-2xl font-bold text-[#1B5E20]">
                    {areaHa > 0 ? areaHa.toFixed(2) : "-"}{" "}
                    <span className="text-sm font-medium text-[#5B6B5B]">hectares</span>
                  </p>
                  <p className="text-xs text-[#5B6B5B]">{areaHa > 0 ? `${areaAcres} acres` : "Draw at least 3 corners"}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPoints(points.slice(0, -1))}
                    disabled={points.length === 0}
                    className="px-3 py-1.5 bg-white hover:bg-[#F7F9F5] disabled:opacity-40 text-[#374151] text-xs font-semibold rounded-md border border-[#E5EBE3] flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoints([])}
                    disabled={points.length === 0}
                    className="px-3 py-1.5 bg-red-50 hover:bg-red-100 disabled:opacity-40 text-red-700 text-xs font-semibold rounded-md border border-red-200 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                </div>
              </div>

              {points.length > 0 && points.length < 3 && (
                <p className="text-xs text-[#B45309] bg-[#FFF8E7] border border-[#F1C40F] rounded-md p-2.5">
                  Add {3 - points.length} more corner{3 - points.length === 1 ? "" : "s"}.
                </p>
              )}

              {isSelfIntersecting && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  Two boundary lines cross each other. Move or remove a corner so the outline does not fold over itself.
                </p>
              )}

              {isTooSmall && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  This boundary is only {areaHa.toFixed(2)} hectares, which is too small for a field. Zoom out a little and
                  draw the whole plot.
                </p>
              )}

              {isTooLarge && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  This boundary covers {areaHa.toFixed(2)} hectares, which is larger than a single plot can be. Zoom in on
                  the map until the field fills the screen, then draw it again.
                </p>
              )}

              {hasOverlap && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                  This boundary overlaps a field you have already registered. Adjust the outline, or check whether you are
                  registering the same plot twice.
                </p>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setActiveStep(1)}
                  className="px-4 py-2.5 bg-white hover:bg-[#F7F9F5] border border-[#E5EBE3] text-[#374151] font-semibold rounded-md flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="button"
                  disabled={!canDraw}
                  onClick={() => setActiveStep(3)}
                  className="flex-1 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white font-semibold rounded-md flex items-center justify-center gap-2"
                >
                  Next: crop and details <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3 */}
          {activeStep === 3 && (
            <form
              onSubmit={handleSubmit((values) => createFarmMutation.mutate(values))}
              className="bg-white border border-[#E5EBE3] rounded-md p-5 space-y-4"
            >
              <h2 className="text-lg font-semibold text-[#1B5E20] border-b border-[#E5EBE3] pb-2">
                Step 3. Crop and details
              </h2>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="border border-[#E5EBE3] rounded-md p-2.5">
                  <p className="text-[#5B6B5B] uppercase tracking-wide text-[10px] font-semibold">Area</p>
                  <p className="text-[#1B5E20] font-bold text-sm">
                    {areaHa.toFixed(2)} ha <span className="font-normal text-[#5B6B5B]">({areaAcres} acres)</span>
                  </p>
                </div>
                <div className="border border-[#E5EBE3] rounded-md p-2.5">
                  <p className="text-[#5B6B5B] uppercase tracking-wide text-[10px] font-semibold">Boundary</p>
                  <p className="text-[#1B5E20] font-semibold text-sm flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> {points.length} corners
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="farm-name" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                  Farm name
                </label>
                <input
                  id="farm-name"
                  {...register("name")}
                  placeholder="For example: North paddy field"
                  className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                />
                <p className="text-[11px] text-[#5B6B5B] mt-1">Any name you recognise this plot by.</p>
                {errors.name && <p className="text-red-600 text-xs mt-1">{errors.name.message}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="farm-crop" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                    Crop grown
                  </label>
                  <select
                    id="farm-crop"
                    {...register("crop_type")}
                    className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                  >
                    {CROPS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="farm-sowing" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                    Sowing date
                  </label>
                  <input
                    id="farm-sowing"
                    type="date"
                    max={todayISO()}
                    {...register("sowing_date")}
                    className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                  />
                  {errors.sowing_date && <p className="text-red-600 text-xs mt-1">{errors.sowing_date.message}</p>}
                </div>
              </div>

              <div>
                <label htmlFor="farm-khasra" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                  Land record number <span className="font-normal text-[#5B6B5B]">(optional)</span>
                </label>
                <input
                  id="farm-khasra"
                  {...register("khasra_number")}
                  placeholder="Khasra, survey or patta number"
                  className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm font-mono text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                />
                <p className="text-[11px] text-[#5B6B5B] mt-1">
                  The number printed on your land document. Leave it blank if the document is not with you, an officer can
                  add it during verification.
                </p>
              </div>

              <div>
                <label htmlFor="farm-scheme" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                  Insurance scheme <span className="font-normal text-[#5B6B5B]">(optional)</span>
                </label>
                <select
                  id="farm-scheme"
                  {...register("insurance_scheme")}
                  className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                >
                  <option value="NONE">Not enrolled yet</option>
                  <option value="PMFBY">PMFBY - Pradhan Mantri Fasal Bima Yojana</option>
                  <option value="RWBCIS">RWBCIS - Restructured Weather Based Crop Insurance</option>
                </select>
                <p className="text-[11px] text-[#5B6B5B] mt-1">
                  {scheme === "PMFBY"
                    ? "Covers yield loss from non-preventable natural risks for the notified crop, as defined in the scheme."
                    : scheme === "RWBCIS"
                    ? "Pays when a weather index for the area, such as rainfall or temperature, crosses the notified trigger."
                    : "You can register the plot now and enrol in a scheme later."}
                </p>
              </div>

              {scheme !== "NONE" && (
                <div>
                  <label htmlFor="farm-policy" className="block text-sm font-semibold text-[#1B5E20] mb-1">
                    Policy number <span className="font-normal text-[#5B6B5B]">(optional)</span>
                  </label>
                  <input
                    id="farm-policy"
                    {...register("insurance_policy_number")}
                    placeholder="From your policy document"
                    className="w-full bg-white border border-[#E5EBE3] rounded-md px-3 py-2 text-sm font-mono text-[#374151] focus:outline-none focus:border-[#2E7D32]"
                  />
                </div>
              )}

              <div className="border border-[#E5EBE3] rounded-md p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#1B5E20]">Village and district</p>
                  <button
                    type="button"
                    onClick={() => setLocationEdited((v) => !v)}
                    className="text-xs text-[#2E7D32] underline"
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
                        <label className="block text-[11px] text-[#5B6B5B] mb-0.5">{label}</label>
                        <input
                          value={location[key]}
                          onChange={(e) => setLocation({ ...location, [key]: e.target.value })}
                          className="w-full bg-white border border-[#E5EBE3] rounded-md px-2 py-1.5 text-xs text-[#374151]"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#374151] pt-1">
                    {[location.village, location.taluka, location.district, location.state].filter(Boolean).join(", ") ||
                      "Not detected from the map. Use 'Correct it' to type the location."}
                  </p>
                )}
              </div>

              <div className="text-[11px] text-[#5B6B5B] bg-[#F7F9F5] border border-[#E5EBE3] rounded-md p-3">
                The boundary you drew is saved as the farm location. Land ownership is verified separately against official
                land records, so the farm is marked pending until that check is done.
              </div>

              {submitError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5 flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" /> {submitError}
                </p>
              )}

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  className="px-4 py-2.5 bg-white hover:bg-[#F7F9F5] border border-[#E5EBE3] text-[#374151] font-semibold rounded-md flex items-center gap-1"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="submit"
                  disabled={createFarmMutation.isPending || !canDraw}
                  className="flex-1 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] disabled:opacity-40 text-white font-semibold rounded-md flex items-center justify-center gap-2"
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

          {/* SUCCESS */}
          {activeStep === 4 && submittedFarm && (
            <div className="bg-white border border-[#E5EBE3] rounded-md p-5 space-y-4">
              <div className="flex items-start gap-3 border-b border-[#E5EBE3] pb-3">
                <CheckCircle2 className="w-8 h-8 text-[#2E7D32] shrink-0" />
                <div>
                  <h2 className="text-lg font-semibold text-[#1B5E20]">Farm registered</h2>
                  <p className="text-xs text-[#5B6B5B]">
                    Farm #{submittedFarm.id} is saved. Satellite monitoring for this boundary starts with the next imagery
                    update.
                  </p>
                </div>
              </div>

              <dl className="text-sm divide-y divide-[#E5EBE3]">
                <div className="flex justify-between py-2">
                  <dt className="text-[#5B6B5B]">Name</dt>
                  <dd className="font-semibold text-[#1B5E20]">{submittedFarm.name}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#5B6B5B]">Crop</dt>
                  <dd className="text-[#1B5E20]">{submittedFarm.crop_type}</dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#5B6B5B]">Area</dt>
                  <dd className="text-[#1B5E20] font-medium">
                    {(submittedFarm.area_hectares ?? 0).toFixed(2)} ha (
                    {calculateAreaAcres(submittedFarm.area_hectares || 0)} acres)
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#5B6B5B]">Location</dt>
                  <dd className="text-[#1B5E20] text-right">
                    {[submittedFarm.village, submittedFarm.district, submittedFarm.state].filter(Boolean).join(", ") ||
                      "Saved from map boundary"}
                  </dd>
                </div>
                <div className="flex justify-between py-2">
                  <dt className="text-[#5B6B5B]">Land record</dt>
                  <dd className="font-mono text-[#1B5E20]">{submittedFarm.khasra_number || "Not provided"}</dd>
                </div>
                <div className="flex justify-between items-center py-2">
                  <dt className="text-[#5B6B5B]">Verification</dt>
                  <dd className="px-2 py-0.5 bg-[#FFF8E7] border border-[#F1C40F] text-[#B45309] text-xs font-semibold rounded-md flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Pending official check
                  </dd>
                </div>
              </dl>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={() => setViewingFarm(submittedFarm)}
                  className="flex-1 px-4 py-2.5 bg-white hover:bg-[#F7F9F5] border border-[#2E7D32] text-[#1B5E20] font-semibold rounded-md flex items-center justify-center gap-2"
                >
                  <Eye className="w-4 h-4" /> View boundary
                </button>
                <button
                  type="button"
                  onClick={startAgain}
                  className="flex-1 px-4 py-2.5 bg-[#2E7D32] hover:bg-[#1B5E20] text-white font-semibold rounded-md flex items-center justify-center gap-2"
                >
                  <RotateCcw className="w-4 h-4" /> Register another farm
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* REGISTERED FARMS */}
      <div className="max-w-7xl mx-auto space-y-4 pt-4">
        <h2 className="text-lg font-semibold text-[#1B5E20] flex items-center gap-2">
          <Wheat className="w-5 h-5 text-[#2E7D32]" /> Your registered farms ({farms.length})
        </h2>

        {farmsLoading && <p className="text-sm text-[#5B6B5B]">Loading your farms...</p>}

        {!farmsLoading && farms.length === 0 && (
          <div className="bg-white border border-[#E5EBE3] rounded-md p-6 text-center space-y-1">
            <p className="text-sm font-semibold text-[#1B5E20]">No farm registered yet</p>
            <p className="text-xs text-[#5B6B5B]">
              Use the steps above to register your first plot, then satellite monitoring and claim filing become available
              for it.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {farms.map((farm) => {
            const hasBoundary = farmBoundaryLatLngs(farm).length >= 3;
            return (
              <div
                key={farm.id}
                className="bg-white border border-[#E5EBE3] rounded-md p-4 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#1B5E20] flex items-center gap-2">
                      <Wheat className="w-4 h-4 text-[#2E7D32]" /> {farm.name}
                    </h3>
                    <span className="px-2 py-0.5 bg-[#E8F5E9] border border-[#2E7D32]/30 text-[#1B5E20] text-[11px] font-semibold rounded-md shrink-0">
                      {farm.crop_type}
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-[#374151]">
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 shrink-0 text-[#5B6B5B]" />
                      {[farm.village, farm.district, farm.state].filter(Boolean).join(", ") ||
                        (hasBoundary ? "Location not recorded" : "No boundary stored")}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 shrink-0 text-[#5B6B5B]" />
                      {farm.area_hectares != null ? farm.area_hectares.toFixed(2) : "-"} ha (
                      {calculateAreaAcres(farm.area_hectares || 0)} acres)
                    </p>
                    <p className="flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 shrink-0 text-[#5B6B5B]" />
                      Land record: <span className="font-mono">{farm.khasra_number || "Not provided"}</span>
                    </p>
                    {farm.insurance_policy_number && (
                      <p className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#5B6B5B]" />
                        Policy: <span className="font-mono">{farm.insurance_policy_number}</span>
                      </p>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-[#FFF8E7] border border-[#F1C40F] text-[#B45309] text-[11px] font-semibold rounded-md">
                    <Clock className="w-3 h-3" /> Pending official verification
                  </span>
                </div>

                <div className="flex gap-2 pt-2 border-t border-[#E5EBE3]">
                  <button
                    type="button"
                    onClick={() => refreshSatelliteMutation.mutate(farm.id)}
                    disabled={refreshSatelliteMutation.isPending}
                    className="py-2 px-2 bg-white hover:bg-[#F7F9F5] border border-[#E5EBE3] text-[#374151] text-xs font-semibold rounded-md flex items-center justify-center gap-1 disabled:opacity-40"
                    title="Fetch latest satellite NDVI"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!hasBoundary}
                    onClick={() => setViewingFarm(farm)}
                    className="flex-1 py-2 bg-white hover:bg-[#F7F9F5] disabled:opacity-40 border border-[#E5EBE3] text-[#374151] text-xs font-semibold rounded-md flex items-center justify-center gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" /> View boundary
                  </button>
                  <Link
                    href="/dashboard/farmer/claims/new"
                    className="flex-1 py-2 bg-white hover:bg-[#F7F9F5] border border-[#2E7D32] text-[#1B5E20] text-xs font-semibold rounded-md flex items-center justify-center gap-1"
                  >
                    File a claim
                  </Link>
                  <button
                    type="button"
                    onClick={() => deleteFarmMutation.mutate(farm.id, { onSuccess: () => setViewingFarm(null) })}
                    disabled={deleteFarmMutation.isPending}
                    className="px-2 py-2 bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-xs font-semibold rounded-md flex items-center justify-center gap-1 disabled:opacity-40"
                    title="Delete this farm"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {viewingFarm && (
        <div className="fixed inset-0 z-[5000] flex items-center justify-center bg-black/70 p-4">
          <div className="bg-white border border-[#E5EBE3] rounded-md w-full max-w-4xl overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-[#E5EBE3]">
              <div>
                <h3 className="text-base font-semibold text-[#1B5E20] flex items-center gap-2">
                  <LandPlot className="w-4 h-4 text-[#5B6B5B]" /> {viewingFarm.name}
                </h3>
                <p className="text-xs text-[#5B6B5B]">
                  {viewingFarm.crop_type} &middot;{" "}
                  {viewingFarm.area_hectares != null ? viewingFarm.area_hectares.toFixed(2) : "-"} ha &middot;{" "}
                  {[viewingFarm.village, viewingFarm.district].filter(Boolean).join(", ") || "Location from boundary"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingFarm(null)}
                className="p-2 hover:bg-[#F7F9F5] rounded-md text-[#5B6B5B]"
                aria-label="Close the map"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3">
              <FarmBoundaryMap boundary={viewingFarm.boundary_geojson || viewingFarm.boundary} height={440} />
              <p className="text-[11px] text-[#5B6B5B] pt-2">
                Latest satellite imagery, refreshed continuously by Esri. Scale bar in metres. The green outline is the
                boundary you registered.
              </p>

              <div className="border-t border-[#E5EBE3] pt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-[#1B5E20]">NDVI history (Sentinel-2)</p>
                  <button
                    type="button"
                    onClick={() => refreshSatelliteMutation.mutate(viewingFarm.id)}
                    disabled={refreshSatelliteMutation.isPending}
                    className="text-xs text-[#2E7D32] underline disabled:opacity-40"
                  >
                    {refreshSatelliteMutation.isPending ? "Refreshing..." : "Refresh"}
                  </button>
                </div>
                {ndviLoading && <p className="text-xs text-[#5B6B5B]">Loading readings...</p>}
                {!ndviLoading && ndviHistory.length === 0 && (
                  <p className="text-xs text-[#5B6B5B]">No satellite readings yet. Tap Refresh to fetch.</p>
                )}
                {!ndviLoading && ndviHistory.length > 0 && (
                  <div className="max-h-40 overflow-y-auto border border-[#E5EBE3] rounded-md">
                    <table className="w-full text-xs">
                      <thead className="bg-[#F7F9F5] text-[#5B6B5B]">
                        <tr>
                          <th className="text-left px-2 py-1">Date</th>
                          <th className="text-left px-2 py-1">NDVI</th>
                          <th className="text-left px-2 py-1">Cloud %</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ndviHistory.map((r, idx) => (
                          <tr key={idx} className="border-t border-[#E5EBE3]">
                            <td className="px-2 py-1">{r.acquisition_date}</td>
                            <td className="px-2 py-1 font-mono">{r.ndvi != null ? Number(r.ndvi).toFixed(3) : "-"}</td>
                            <td className="px-2 py-1">{r.cloud_cover != null ? Number(r.cloud_cover).toFixed(1) : "-"}</td>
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
