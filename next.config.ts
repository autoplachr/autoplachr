import type { NextConfig } from "next";

const staticExport = process.env.AUTOPLAC_STATIC_EXPORT === "1";
const config: NextConfig = {
  ...(staticExport ? { output: "export" as const } : {}),
  ...(staticExport ? { pageExtensions: ["export.tsx", "tsx", "jsx", "js"] } : {}),
  allowedDevOrigins: ["*.trycloudflare.com", "*.loca.lt", "*.ngrok-free.app", "*.autoplac.hr", "localhost", "127.0.0.1"],
  poweredByHeader: false,
  // Report-only bundle analysis (scripts/perf-report.mjs --modules); normal builds ship no source maps.
  ...(process.env.AUTOPLAC_ANALYZE === "1" ? { productionBrowserSourceMaps: true } : {}),
  experimental: { inlineCss: staticExport },
  env: { NEXT_PUBLIC_AUTOPLAC_STATIC_EXPORT: staticExport ? "1" : "0" },
  images: {
    unoptimized: staticExport,
    // Listing photos render at quality 90 (DESIGN.md §4.6); 75 stays available for small UI images.
    qualities: [75, 90],
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/public/**" }],
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagservices.com https://pagead2.googlesyndication.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://thumb.wikimedia.org https://upload.wikimedia.org https://*.supabase.co; font-src 'self' data:; connect-src 'self' https://*.supabase.co https:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};
export default config;
