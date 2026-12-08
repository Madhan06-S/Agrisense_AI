"use client";

import dynamic from "next/dynamic";

// The WebGL meadow only ever runs in the browser, and only inside the farmer portal.
const LifelikeMeadow = dynamic(() => import("@/components/LifelikeMeadow"), {
  ssr: false,
  loading: () => null,
});

/**
 * One fixed meadow behind every farmer route. Mounted once in the farmer layout,
 * so navigating between pages does not rebuild the scene.
 */
export function FarmerBackdrop() {
  return (
    <div className="fixed inset-0 z-0" aria-hidden="true">
      <LifelikeMeadow
        palette={{ sky: "golden", grass: "lush", flowers: "wild" }}
        meadow={{ grass: 6, flowers: 5, trees: 6, butterflies: 4 }}
        look={{ focus: 4, glow: 3, rays: 3, grain: 2, vignette: 3 }}
        wind={4}
        grow={false}
        advanced={{ quality: "medium", pixelRatio: 1.25, exposure: 1.1 }}
        style={{ width: "100%", height: "100%", aspectRatio: "auto" }}
      />
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(7,17,12,0.5)_0%,rgba(7,17,12,0.28)_42%,rgba(6,14,10,0.6)_100%)]" />
    </div>
  );
}
