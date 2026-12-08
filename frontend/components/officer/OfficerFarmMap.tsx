"use client";

import { useEffect } from "react";
import { MapContainer, Polygon, TileLayer, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface OfficerFarmShape {
  id: number;
  name: string;
  crop_type?: string | null;
  district?: string | null;
  boundary_geojson?: { type: "Polygon"; coordinates: number[][][] } | null;
  ndvi?: number | null;
}

function positionsFor(farm: OfficerFarmShape): [number, number][] {
  const ring = farm.boundary_geojson?.coordinates?.[0] ?? [];
  return ring.map((c) => [c[1], c[0]] as [number, number]);
}

export function healthColor(ndvi?: number | null): string {
  if (ndvi === null || ndvi === undefined) return "#94a3b8";
  if (ndvi >= 0.35) return "#1f7a4d";
  if (ndvi >= 0.25) return "#e8a317";
  return "#b3382a";
}

function FitFarms({ farms }: { farms: OfficerFarmShape[] }) {
  const map = useMap();

  useEffect(() => {
    const all: [number, number][] = [];
    farms.forEach((farm) => positionsFor(farm).forEach((p) => all.push(p)));
    if (all.length > 0) {
      map.fitBounds(L.latLngBounds(all), { padding: [28, 28], maxZoom: 13 });
    }
  }, [farms, map]);

  return null;
}

export default function OfficerFarmMap({ farms, height = 380 }: { farms: OfficerFarmShape[]; height?: number }) {
  const drawable = farms.filter((farm) => positionsFor(farm).length >= 3);
  const all: [number, number][] = [];
  drawable.forEach((farm) => positionsFor(farm).forEach((p) => all.push(p)));
  const center: [number, number] = all.length
    ? [
        all.reduce((sum, p) => sum + p[0], 0) / all.length,
        all.reduce((sum, p) => sum + p[1], 0) / all.length,
      ]
    : [11.1271, 78.6569];

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-line" style={{ height }}>
      <MapContainer center={center} zoom={7} className="h-full w-full" scrollWheelZoom={false}>
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          maxZoom={19}
        />
        <FitFarms farms={drawable} />
        {drawable.map((farm) => {
          const positions = positionsFor(farm);
          const color = healthColor(farm.ndvi);
          return (
            <Polygon
              key={farm.id}
              positions={positions}
              pathOptions={{ color, fillColor: color, fillOpacity: 0.24, weight: 2 }}
            >
              <Tooltip sticky>
                <div className="text-[12px]">
                  <strong>{farm.name}</strong>
                  <br />
                  {farm.crop_type ? `${farm.crop_type} · ` : ""}
                  {farm.ndvi !== null && farm.ndvi !== undefined
                    ? `NDVI ${farm.ndvi.toFixed(2)}`
                    : "No NDVI reading"}
                </div>
              </Tooltip>
            </Polygon>
          );
        })}
      </MapContainer>

      <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-lg border border-line bg-surface/95 px-3 py-2 shadow-sm backdrop-blur">
        <p className="mb-1 text-[11px] font-semibold text-text">Crop greenness</p>
        <ul className="space-y-0.5 text-[11px] text-muted">
          <li className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: "#1f7a4d" }} /> Healthy 0.35+
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: "#e8a317" }} /> Watch 0.25–0.35
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: "#b3382a" }} /> Needs help &lt; 0.25
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: "#94a3b8" }} /> No reading
          </li>
        </ul>
      </div>
    </div>
  );
}
