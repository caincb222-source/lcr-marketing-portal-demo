import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Agent headshots and listing photos are hosted on Lofty/Chime CDNs.
    remotePatterns: [
      { protocol: "https", hostname: "cdn.lofty.com" },
      { protocol: "https", hostname: "cdn.chime.me" },
      { protocol: "https", hostname: "img.chime.me" },
      { protocol: "https", hostname: "**.canva.com" },
    ],
  },

  // Chromium must not be bundled by webpack — it ships native binaries and a
  // brotli payload that only work when required from node_modules at runtime.
  serverExternalPackages: ["@sparticuz/chromium", "playwright-core"],

  outputFileTracingIncludes: {
    // The flyer renderer reads brand marks and woff2 files off disk. Next's
    // tracer can't see through fs.readFileSync, so these are named explicitly
    // or the deployed function renders a fontless, logo-less page.
    "/api/internal/fulfill": [
      "./public/brand/**",
      "./public/flyer-fonts/**",
      // serverExternalPackages stops webpack bundling Chromium, but the tracer
      // still misses bin/*.br because no JS imports those files - they are read
      // off disk at launch. Without this the deployed function fails with
      // 'The input directory "/var/task/node_modules/@sparticuz/chromium/bin"
      // does not exist'.
      "./node_modules/@sparticuz/chromium/bin/**",
    ],
  },

  /* The completed IABS 1-2 keeps the filename it was uploaded with, but the
     public path is a legal citation - it gets printed, emailed and handed to
     the website vendor - so it is served under a stable, readable URL. Change
     the destination if the file is ever re-uploaded; never change the source. */
  async rewrites() {
    return [
      {
        source: "/iabs-1-2.pdf",
        destination:
          "/Information_about_Brokerage_Services__Seller_Landlord____11_25_1_1.pdf",
      },
    ];
  },
};

export default nextConfig;
