"use client";

import { useEffect } from "react";
import { MapContainer, TileLayer, Polygon, Marker, ScaleControl, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { BASE_MAPS } from "@/components/MapComponent";

const pinIcon = L.divIcon({
  className: "farm-boundary-pin",
  html: `
    <div class="flex items-center justify-center">
      <div class="w-4 h-4 bg-red-700 border-2 border-white rounded-full shadow-md"></div>
    </div>
  `,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

interface FarmBoundaryMapProps {
  boundary: { type: "Polygon"; coordinates: number[][][] } | null | undefined;
  center?: [number, number] | null;
  height?: number;
}

function FitToBoundary({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length >= 3) {
      map.fitBounds(L.latLngBounds(positions), { padding: [28, 28], maxZoom: 18 });
    } else if (positions.length > 0) {
      map.setView(positions[0], 16);
    }
  }, [positions, map]);
  return null;
}

export default function FarmBoundaryMap({ boundary, center, height = 420 }: FarmBoundaryMapProps) {
  const ring = boundary?.coordinates?.[0] ?? [];
  const positions = ring.map((c) => [c[1], c[0]] as [number, number]);
  const fallbackCenter: [number, number] = positions.length
    ? positions.reduce<[number, number]>(
        (acc, p) => [acc[0] + p[0] / positions.length, acc[1] + p[1] / positions.length],
        [0, 0]
      )
    : center ?? [21.1458, 79.0882];

  return (
    <div className="w-full rounded-md overflow-hidden border border-[#C7D3C4]" style={{ height }}>
      <MapContainer center={fallbackCenter} zoom={16} className="w-full h-full" zoomControl>
        <TileLayer
          url={BASE_MAPS.satellite.url}
          attribution={BASE_MAPS.satellite.attribution}
          maxNativeZoom={BASE_MAPS.satellite.maxNativeZoom}
          maxZoom={BASE_MAPS.satellite.maxZoom}
        />
        <FitToBoundary positions={positions} />
        <ScaleControl position="bottomleft" imperial={false} />
        {positions.length >= 3 && (
          <Polygon
            positions={positions}
            pathOptions={{ color: "#16a34a", fillColor: "#16a34a", fillOpacity: 0.25, weight: 3 }}
          />
        )}
        {positions.length >= 3 && <Marker position={fallbackCenter} icon={pinIcon} />}
      </MapContainer>
    </div>
  );
}
