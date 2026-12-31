import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://image.tmdb.org https://static.tvmaze.com",
  "font-src 'self' data:",
  // Bulut yedeği (lib/gist-sync.ts) tarayıcıdan doğrudan GitHub'a bağlanır.
  // HLS akışları (lib/dizipal.ts) storage*.storagedomain*.cfd üzerinden gelir.
  `connect-src 'self' https://api.github.com https://gist.githubusercontent.com https://storagedomain.cfd https://*.storagedomain.cfd https://*.storagedomain1.cfd https://*.storagedomain2.cfd https://*.storagedomain3.cfd https://*.storagedomain4.cfd${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob: https:",
  "frame-src 'self' https://cinesrc.st https://vidsrc.party https://vidnest.pro https://vidsrc.pm https://embedwave.cc https://vidsrc.to https://vidlink.pro https://vidfast.pro https://2embed.cc https://www.youtube-nocookie.com https://www.youtube.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const noindexHeaders = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
const noindexPaths = [
  "/kesfet",
  "/search",
  "/movie/:path*",
  "/tv/:path*",
  "/tvm/:path*",
  "/izle/:path*",
  "/takvim",
  "/listem",
  "/hesap",
  "/api/:path*",
];

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  ...(isDev
    ? []
    : [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]),
];

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "image.tmdb.org",
        pathname: "/t/p/**",
      },
      {
        protocol: "https",
        hostname: "static.tvmaze.com",
        pathname: "/uploads/**",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // Tarayıcı service worker'ı her açılışta yeniden denetlesin (Next PWA rehberi).
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
      ...noindexPaths.map((source) => ({ source, headers: noindexHeaders })),
    ];
  },
};

export default nextConfig;
