import type { NextConfig } from "next";

// NEXT_PUBLIC_API_URL is the full API root (e.g. http://localhost:8000/api/v1).
// Rewrites must target the origin only, otherwise the /api/v1 prefix is applied twice.
const apiRoot = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1").replace(/\/+$/, "");
const backendOrigin = apiRoot.replace(/\/api(\/v\d+)?$/, "");

const nextConfig: NextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: false,
  },
  async rewrites() {
    return {
      afterFiles: [
        {
          source: "/api/v1/:path*",
          destination: `${backendOrigin}/api/v1/:path*`,
        },
      ],
      fallback: [],
    };
  },
};

export default nextConfig;
