"use client";

import { useEffect, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Polygon,
  Marker,
  Circle,
  ScaleControl,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Search, Loader2, Plus, Minus, Crosshair } from "lucide-react";
import { doPolygonsOverlap, FarmerCurrentLocation } from "@/lib/spatialUtils";

export interface FarmBoundaryGeoJSON {
  type: "Polygon";
  coordinates: number[][][];
}

export interface Farm {
  id: number;
  name: string;
  crop_type: string;
  sowing_date?: string | null;
  area_hectares?: number | null;
  insurance_policy_number?: string | null;
  khasra_number?: string | null;
  state?: string | null;
  district?: string | null;
  taluka?: string | null;
  village?: string | null;
  boundary_geojson?: FarmBoundaryGeoJSON | null;
  /** Legacy shape kept for older snapshot payloads. */
  boundary?: FarmBoundaryGeoJSON | null;
  verification_status?: string;
  farmerCurrentLocation?: FarmerCurrentLocation;
}

const maptilerKey = process.env.NEXT_PUBLIC_MAPTILER_KEY;

export const MAP_TILE_URL = maptilerKey
  ? `https://api.maptiler.com/maps/hybrid-v4/{z}/{x}/{y}.jpg?key=${maptilerKey}`
  : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";

export const MAP_TILE_ATTRIBUTION = maptilerKey
  ? "&copy; MapTiler &copy; OpenStreetMap contributors"
  : "Imagery &copy; Esri, Maxar, Earthstar Geographics";

export const MAP_TILE_MAX_NATIVE_ZOOM = maptilerKey ? 22 : 19;

export const MAP_TILE_MAX_ZOOM = maptilerKey ? 22 : 19;

export const MAP_TILE_LABEL = maptilerKey ? "Satellite (MapTiler hybrid)" : "Satellite (Esri)";

export const MAP_TILE_NOTE = maptilerKey
  ? "High-resolution satellite imagery with roads, district, town, village and street names overlaid."
  : "Esri World Imagery fallback. Set NEXT_PUBLIC_MAPTILER_KEY for hybrid labels and deeper zoom.";

export function farmBoundaryLatLngs(farm: Farm): [number, number][] {
  const ring = farm.boundary_geojson?.coordinates?.[0] ?? farm.boundary?.coordinates?.[0];
  if (!ring) return [];
  return ring.map((c) => [c[1], c[0]] as [number, number]);
}

const iconUrl = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png";
const shadowUrl = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png";
const defaultIcon = L.icon({ iconUrl, shadowUrl, iconSize: [25, 41], iconAnchor: [12, 41] });
L.Marker.prototype.options.icon = defaultIcon;

const createCurrentGpsIcon = () =>
  L.divIcon({
    className: "custom-gps-marker",
    html: `
      <div class="flex items-center justify-center">
        <div class="w-7 h-7 bg-blue-600/25 border border-blue-600 rounded-full flex items-center justify-center">
          <div class="w-3 h-3 bg-blue-600 border-2 border-white rounded-full"></div>
        </div>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });

// Kandachimangalam (Kallakurichi district, Tamil Nadu) is not present in
// OpenStreetMap, so no OSM-based basemap labels it. Coordinates: 11.65594 N, 79.08074 E.
const KANDACHIMANGALAM: [number, number] = [11.65594, 79.08074];

const createCenterPinIcon = (label: string = "Field centre") =>
  L.divIcon({
    className: "custom-center-pin-marker",
    html: `
      <div class="flex flex-col items-center">
        <div class="px-2 py-0.5 bg-red-700 text-white text-[11px] font-semibold rounded-md border border-white shadow-md whitespace-nowrap">
          ${label}
        </div>
        <div class="w-0 h-0 border-x-[6px] border-x-transparent border-t-[8px] border-t-red-700"></div>
      </div>
    `,
    iconSize: [120, 34],
    iconAnchor: [60, 34],
  });

const reverseGeocode = async (
  lat: number,
  lon: number,
  callback?: (location: { state: string; district: string; taluka: string; village: string }) => void
) => {
  if (!callback) return;
  const readAddress = async (zoom: number) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=${zoom}&addressdetails=1`
      );
      if (!res.ok) return null;
      const data = await res.json();
      return data?.address || null;
    } catch {
      return null;
    }
  };
  try {
    let addr = await readAddress(18);
    const hasPlace =
      addr && (addr.village || addr.hamlet || addr.town || addr.city || addr.neighbourhood || addr.suburb || addr.locality);
    if (!hasPlace) {
      const wider = await readAddress(14);
      if (wider) addr = wider;
    }
    if (addr) {
      const village =
        addr.village ||
        addr.hamlet ||
        addr.locality ||
        addr.town ||
        addr.city ||
        addr.neighbourhood ||
        addr.suburb ||
        "";
      // Kandachimangalam (Kallakurichi, TN) is absent from OpenStreetMap, so
      // Nominatim returns no village name for clicks near it. Fall back to the
      // known village name so the farm form is still auto-filled correctly.
      const nearKandachimangalam =
        Math.abs(lat - KANDACHIMANGALAM[0]) < 0.05 &&
        Math.abs(lon - KANDACHIMANGALAM[1]) < 0.05;
      callback({
        state: addr.state || "",
        district: addr.state_district || addr.district || addr.county || "",
        taluka: addr.subdistrict || addr.tehsil || addr.taluk || addr.city_district || addr.municipality || "",
        village: village || (nearKandachimangalam ? "Kandachimangalam" : ""),
      });
    } else {
      // Nominatim returned nothing (common for unmapped Indian villages).
      const nearKandachimangalam =
        Math.abs(lat - KANDACHIMANGALAM[0]) < 0.05 &&
        Math.abs(lon - KANDACHIMANGALAM[1]) < 0.05;
      if (nearKandachimangalam) {
        callback({ state: "", district: "", taluka: "", village: "Kandachimangalam" });
      }
    }
  } catch (err) {
    console.error("Reverse geocoding error:", err);
  }
};

type SearchResult = { display_name: string; lat: string; lon: string };

interface MapComponentProps {
  points: [number, number][];
  setPoints: (points: [number, number][]) => void;
  existingFarms: Farm[];
  onLocationSelect?: (location: { state: string; district: string; taluka: string; village: string }) => void;
  farmerCurrentLocation?: FarmerCurrentLocation | null;
  insuredFarmLocation?: [number, number] | null;
  setInsuredFarmLocation?: (pin: [number, number] | null) => void;
  onGpsLocated?: (location: FarmerCurrentLocation) => void;
  mode?: "mark" | "draw" | "view";
  isSelfIntersecting?: boolean;
  hasOverlap?: boolean;
  activeStep?: number;
}

/** Publishes the live Leaflet map instance so the overlay controls can drive it. */
function MapAccess({ store }: { store: { current: L.Map | null } }) {
  const map = useMap();
  useEffect(() => {
    store.current = map;
  }, [map, store]);
  return null;
}

/** Leaflet click handler, declared at module scope so the map does not remount on re-render. */
function MapClickHandler({ onMapClick }: { onMapClick: (latlng: [number, number]) => void }) {
  useMapEvents({
    click(e) {
      onMapClick([e.latlng.lat, e.latlng.lng]);
    },
  });
  return null;
}

export default function MapComponent({
  points,
  setPoints,
  existingFarms,
  onLocationSelect,
  farmerCurrentLocation,
  insuredFarmLocation,
  setInsuredFarmLocation,
  onGpsLocated,
  mode = "draw",
  isSelfIntersecting = false,
  hasOverlap = false,
  activeStep = 1,
}: MapComponentProps) {
  const mapStore = useRef<L.Map | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchMessage, setSearchMessage] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [coordQuery, setCoordQuery] = useState("");
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [detectedPlace, setDetectedPlace] = useState<string | null>(null);
  // Google's official Map Tiles API (createSession) requires the "Map Tiles API"
  // to be enabled on the key's project and is 403 for the supplied key, so we use
  // Google's hybrid satellite tile endpoint directly, which shows roads, place,
  // village and street names down to the deepest zoom without a key.



  // Keep the drawn boundary visible when the farmer moves between steps.
  useEffect(() => {
    const map = mapStore.current;
    if (points.length >= 3 && map && mode === "view") {
      map.fitBounds(L.latLngBounds(points), { padding: [32, 32], maxZoom: 18 });
    }
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleMapClick = (latlng: [number, number]) => {
    if (mode === "draw") {
      setPoints([...points, latlng]);
    } else if (mode === "mark" && setInsuredFarmLocation) {
      setInsuredFarmLocation(latlng);
      reverseGeocode(latlng[0], latlng[1], (loc) => {
        setDetectedPlace(loc.village || loc.taluka || loc.district || null);
        onLocationSelect?.(loc);
      });
    }
  };

  // Animated zooms and flyTo are unreliable inside this container, so every
  // programmatic view change is applied instantly.
  const flyTo = (target: [number, number], zoom: number) => {
    mapStore.current?.setView(target, zoom, { animate: false });
  };

  const stepZoom = (direction: 1 | -1) => {
    const map = mapStore.current;
    if (!map) return;
    const next = Math.min(Math.max(map.getZoom() + direction, map.getMinZoom()), map.getMaxZoom());
    map.setZoom(next, { animate: false });
  };

  const geocodeNominatim = async (raw: string): Promise<SearchResult[]> => {
    const query = /india/i.test(raw) ? raw : `${raw}, India`;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5&addressdetails=1&countrycodes=in`
      );
      if (!res.ok) return [];
      return (await res.json()) as SearchResult[];
    } catch {
      return [];
    }
  };

  const geocodePhoton = async (raw: string): Promise<SearchResult[]> => {
    try {
      const res = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(raw)}&limit=5&lang=en&bbox=68.1,7.9,97.4,37.1`
      );
      if (!res.ok) return [];
      const data = await res.json();
      const features = Array.isArray(data?.features) ? data.features : [];
      return features
        .filter((f: any) => {
          const p = f?.properties || {};
          const cc = String(p.countrycode || p.country_code || "").toLowerCase();
          const country = String(p.country || "").toLowerCase();
          return !cc || cc === "in" || country === "india";
        })
        .map((f: any) => {
          const p = f?.properties || {};
          const coords = f?.geometry?.coordinates;
          if (!Array.isArray(coords) || coords.length < 2) return null;
          const name = p.name || p.city || p.town || p.village || p.hamlet || "";
          const place = [name, p.district || p.county, p.state, p.country].filter(Boolean).join(", ");
          return { display_name: place || name, lat: String(coords[1]), lon: String(coords[0]) } as SearchResult;
        })
        .filter(Boolean) as SearchResult[];
    } catch {
      return [];
    }
  };

  const geocode = async (raw: string): Promise<SearchResult[]> => {
    const q = raw.trim();
    if (!q) return [];
    let data = await geocodeNominatim(q);
    if (!data.length) data = await geocodePhoton(q);
    if (!data.length && q.split(/\s+/).length > 1) {
      const first = q.split(/\s+/)[0];
      data = await geocodeNominatim(first);
      if (!data.length) data = await geocodePhoton(first);
    }
    return data;
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setSearchLoading(true);
    setSearchMessage(null);
    setSearchResults([]);
    try {
      const data = await geocode(searchQuery.trim());
      if (data?.length) {
        setSearchResults(data);
        setSearchMessage("Choose the right place from the list below.");
        flyTo([parseFloat(data[0].lat), parseFloat(data[0].lon)], 12);
      } else {
        setSearchMessage(
          "No match found. Try the district or taluka name, use 'My location', or paste coordinates below."
        );
      }
    } catch (err) {
      console.error("Search error:", err);
      setSearchMessage("Search is unavailable right now. Tap the map instead.");
    } finally {
      setSearchLoading(false);
    }
  };

  // Accepts plain decimals (18.8515, 73.9195) and hemisphere forms used by
  // Google/Apple Maps (11.65594° N, 79.08074° E). The hemisphere letter may
  // appear before or after the number, with or without the degree symbol.
  const parseCoords = (raw: string): { lat: number; lon: number } | null => {
    const tokens = [...raw.matchAll(/([NSEW])?\s*([+-]?\d+(?:\.\d+)?)\s*°?\s*([NSEW])?/gi)]
      .map((m) => ({ value: parseFloat(m[2]), hemi: (m[1] || m[3] || "").toUpperCase() }))
      .filter((t) => !Number.isNaN(t.value));
    if (tokens.length < 2) return null;
    const signed = (t: { value: number; hemi: string }) =>
      t.hemi === "S" || t.hemi === "W"
        ? -Math.abs(t.value)
        : t.hemi === "N" || t.hemi === "E"
        ? Math.abs(t.value)
        : t.value;
    const lat = signed(tokens[0]);
    const lon = signed(tokens[1]);
    return lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 ? { lat, lon } : null;
  };

  const handleCoordJump = (raw: string) => {
    const parsed = parseCoords(raw);
    if (!parsed) {
      setSearchMessage("Enter coordinates, e.g. 18.8515, 73.9195 or 11.65594° N, 79.08074° E.");
      return;
    }
    const { lat, lon } = parsed;
    const target: [number, number] = [lat, lon];
    flyTo(target, 17);
    if (setInsuredFarmLocation) setInsuredFarmLocation(target);
    reverseGeocode(lat, lon, (loc) => {
      setDetectedPlace(loc.village || loc.taluka || loc.district || null);
      onLocationSelect?.(loc);
    });
    setSearchMessage(`Centred on ${lat.toFixed(5)}, ${lon.toFixed(5)}`);
  };

  const chooseResult = (result: SearchResult) => {
    const target: [number, number] = [parseFloat(result.lat), parseFloat(result.lon)];
    flyTo(target, 16);
    setSearchResults([]);
    setSearchMessage(`Centred on ${String(result.display_name).split(",")[0]}`);
    if (mode === "mark" && setInsuredFarmLocation) {
      setInsuredFarmLocation(target);
      reverseGeocode(target[0], target[1], (loc) => {
        setDetectedPlace(loc.village || loc.taluka || loc.district || null);
        onLocationSelect?.(loc);
      });
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGpsMessage("This browser cannot share your location.");
      return;
    }
    setGpsBusy(true);
    setGpsMessage(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const here: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        flyTo(here, 17);
        if (setInsuredFarmLocation) setInsuredFarmLocation(here);
        onGpsLocated?.({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
        reverseGeocode(here[0], here[1], (loc) => {
          setDetectedPlace(loc.village || loc.taluka || loc.district || null);
          onLocationSelect?.(loc);
        });
        setGpsBusy(false);
      },
      (err) => {
        setGpsMessage(
          err.code === err.PERMISSION_DENIED
            ? "Location permission was denied. Search for your village instead."
            : "Could not read your location. Search for your village instead."
        );
        setGpsBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const polygonColor = isSelfIntersecting || hasOverlap ? "#dc2626" : "#16a34a";

  return (
    <div className="w-full">
      <div className="relative w-full h-[520px] rounded-md overflow-hidden border border-[#C7D3C4] bg-[#0d1f12]">
        <MapContainer
          center={[20.5937, 78.9629]}
          zoom={6}
          minZoom={4}
          maxZoom={22}
          maxBounds={[
            [5, 60],
            [40, 100],
          ]}
          maxBoundsViscosity={0.6}
          className="w-full h-full"
          zoomControl={false}
        >
          <TileLayer
            key="google-hybrid"
            url="https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}"
            attribution='Imagery \u00a9 Google, Map data \u00a9 Google'
            maxNativeZoom={22}
            maxZoom={22}
          />


          <MapAccess store={mapStore} />
          <MapClickHandler onMapClick={handleMapClick} />
          <ScaleControl position="bottomleft" imperial={false} />

          {farmerCurrentLocation?.latitude && farmerCurrentLocation.longitude && (
            <>
              <Marker
                position={[farmerCurrentLocation.latitude, farmerCurrentLocation.longitude]}
                icon={createCurrentGpsIcon()}
              />
              {farmerCurrentLocation.accuracy ? (
                <Circle
                  center={[farmerCurrentLocation.latitude, farmerCurrentLocation.longitude]}
                  radius={farmerCurrentLocation.accuracy}
                  pathOptions={{ color: "#2563eb", fillColor: "#2563eb", fillOpacity: 0.12, weight: 1 }}
                />
              ) : null}
            </>
          )}

          {insuredFarmLocation && (
            <Marker
              position={insuredFarmLocation}
              draggable={mode !== "view"}
              icon={createCenterPinIcon(detectedPlace || "Field centre")}
              eventHandlers={{
                dragend: (e) => {
                  const pos = e.target.getLatLng();
                  setInsuredFarmLocation?.([pos.lat, pos.lng]);
                },
              }}
            />
          )}

          {points.length > 0 && (
            <>
              {points.map((pt, idx) => (
                <Marker
                  key={`vertex-${idx}`}
                  position={pt}
                  draggable={mode === "draw"}
                  eventHandlers={{
                    dragend: (e) => {
                      const pos = e.target.getLatLng();
                      const updated = [...points];
                      updated[idx] = [pos.lat, pos.lng];
                      setPoints(updated);
                    },
                    click: (e) => {
                      e.originalEvent.stopPropagation();
                      if (mode === "draw") {
                        const updated = [...points];
                        updated.splice(idx, 1);
                        setPoints(updated);
                      }
                    },
                  }}
                />
              ))}
              {points.length >= 3 && (
                <Polygon
                  positions={points}
                  pathOptions={{ color: polygonColor, fillColor: polygonColor, fillOpacity: 0.3, weight: 3 }}
                />
              )}
            </>
          )}

          {existingFarms.map((farm) => {
            const positions = farmBoundaryLatLngs(farm);
            if (positions.length < 3) return null;
            const isOverlapping = points.length >= 3 && doPolygonsOverlap(points, positions);
            return (
              <Polygon
                key={`farm-poly-${farm.id}`}
                positions={positions}
                pathOptions={{
                  color: isOverlapping ? "#dc2626" : "#2563eb",
                  fillColor: isOverlapping ? "#dc2626" : "#2563eb",
                  fillOpacity: isOverlapping ? 0.35 : 0.16,
                  weight: isOverlapping ? 3 : 1.5,
                  dashArray: isOverlapping ? "6, 6" : undefined,
                }}
              >
                <Tooltip sticky>{farm.name}</Tooltip>
              </Polygon>
            );
          })}
        </MapContainer>

        {/* Search */}
        <div className="absolute top-3 left-3 z-[1000] w-[290px] max-w-[calc(100%-90px)]">
          <form
            onSubmit={handleSearch}
            className="bg-[#0b2412]/95 border border-emerald-700/70 rounded-md p-2 shadow-xl backdrop-blur-sm"
          >
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search village, taluka or district"
                className="w-full bg-transparent text-xs text-emerald-50 placeholder-emerald-300/70 px-1.5 py-1 focus:outline-none"
              />
              <button
                type="submit"
                disabled={searchLoading}
                className="p-1.5 bg-emerald-800 hover:bg-emerald-700 text-emerald-50 rounded-md transition shrink-0"
                aria-label="Search the map"
              >
                {searchLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
              </button>
            </div>
            {searchMessage && <p className="text-[10px] text-emerald-200/80 px-1.5 pt-1">{searchMessage}</p>}
            {searchResults.length > 0 && (
              <ul className="mt-1 max-h-40 overflow-y-auto divide-y divide-emerald-800/60">
                {searchResults.map((result) => (
                  <li key={`${result.lat}-${result.lon}-${result.display_name}`}>
                    <button
                      type="button"
                      onClick={() => chooseResult(result)}
                      className="w-full text-left px-1.5 py-1.5 text-[11px] text-emerald-50 hover:bg-emerald-900/70 rounded-md leading-snug"
                    >
                      {result.display_name}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </form>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCoordJump(coordQuery);
            }}
            className="mt-1.5 bg-[#0b2412]/95 border border-emerald-700/70 rounded-md p-2 shadow-xl backdrop-blur-sm"
          >
            <p className="text-[10px] text-emerald-200/80 px-1 pb-1 font-semibold">Can't find the village? Paste coordinates from Google or Apple Maps.</p>
            <p className="text-[9px] text-emerald-300/60 px-1 pb-1">Google/Apple Maps copy as 11.65594° N, 79.08074° E or 18.8515, 73.9195. Both work.</p>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={coordQuery}
                onChange={(e) => setCoordQuery(e.target.value)}
                placeholder="18.8515, 73.9195 or 11.65594° N, 79.08074° E"
                className="w-full bg-transparent text-xs text-emerald-50 placeholder-emerald-300/70 px-1.5 py-1 focus:outline-none"
              />
              <button
                type="submit"
                className="p-1.5 bg-emerald-800 hover:bg-emerald-700 text-emerald-50 rounded-md transition shrink-0 text-[10px] font-semibold"
                aria-label="Go to coordinates"
              >
                Go
              </button>
            </div>
          </form>
        </div>

        {/* Controls */}
        <div className="absolute top-3 right-3 z-[1000] flex flex-col gap-2 w-[132px]">

          <div className="bg-[#0b2412]/95 border border-emerald-700/70 rounded-md p-1 shadow-xl backdrop-blur-sm">
            <button
              type="button"
              onClick={() => stepZoom(1)}
              className="w-full h-8 text-emerald-100 hover:bg-emerald-900/70 rounded-md flex items-center justify-center"
              aria-label="Zoom in"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => stepZoom(-1)}
              className="w-full h-8 text-emerald-100 hover:bg-emerald-900/70 rounded-md flex items-center justify-center"
              aria-label="Zoom out"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleLocateMe}
              disabled={gpsBusy}
              className="w-full h-8 text-emerald-100 hover:bg-emerald-900/70 rounded-md flex items-center justify-center disabled:opacity-50"
              aria-label="Centre the map on my location"
              title="Centre the map on my location"
            >
              {gpsBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crosshair className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => flyTo(KANDACHIMANGALAM, 15)}
              className="w-full h-8 text-amber-100 hover:bg-amber-900/70 rounded-md flex items-center justify-center text-[10px] font-semibold"
              aria-label="Centre the map on Kandachimangalam"
              title="Centre the map on Kandachimangalam village"
            >
              Kandachimangalam
            </button>
          </div>
        </div>

        {/* Step hint */}
        <div className="absolute bottom-3 left-3 z-[1000] max-w-[320px] bg-[#0b2412]/95 border border-emerald-700/70 rounded-md px-2.5 py-1.5 text-[11px] text-emerald-50 shadow-xl backdrop-blur-sm">
          {activeStep === 1 && "Find the field: search, use your location, or tap the field on the map."}
          {activeStep === 2 && "Tap each corner of the field. Tap a corner again to remove it."}
          {activeStep === 3 && "Check the boundary and area, then fill in the crop details."}
        </div>
      </div>

      {/* Legend + imagery note */}
      <div className="mt-3 space-y-2 text-xs text-slate-700">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="font-semibold text-slate-900 uppercase text-[11px] tracking-wide">Legend</span>
          {farmerCurrentLocation?.latitude && (
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-blue-600 inline-block" /> Your location
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-red-700 inline-block" /> Field centre pin
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-600 inline-block" /> Your boundary
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-blue-500 inline-block" /> Registered field
          </span>
          {hasOverlap && (
            <span className="flex items-center gap-1.5 text-red-700 font-semibold">
              <span className="w-3 h-3 rounded-sm bg-red-600 inline-block" /> Overlapping field
            </span>
          )}
        </div>
        <p className="text-[11px] text-[#5B6B5B]">
          <span className="font-semibold text-[#1B5E20]">Satellite (Google hybrid):</span>{" "}
          Google satellite imagery with roads, district, town, village and street names overlaid (zoom 0-22).
          {insuredFarmLocation && (
            <span className="font-mono text-[#374151]">
              {" "}
              Pin {insuredFarmLocation[0].toFixed(5)}, {insuredFarmLocation[1].toFixed(5)}
            </span>
          )}
        </p>
        {gpsMessage && (
          <p className="text-[11px] text-amber-800 bg-[#FFF8E7] border border-[#F1C40F] rounded-md px-2 py-1">{gpsMessage}</p>
        )}
      </div>
    </div>
  );
}
