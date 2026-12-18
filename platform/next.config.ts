import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The SMARK API engine (src/server.mjs, run with SERVE_WEB=0) keeps its live prices, chain reads and post-quantum ledger.
// Next fronts it: these paths are proxied to it, everything else (site, /admin, sign-in, contract) is served here.
const SMARK_API = (process.env.SMARK_API_URL || "http://127.0.0.1:5951").replace(/\/$/, "");
const PROXIED = ["health", "live", "chain", "backtest", "markets", "sessions", "pq"];

// The site's own security headers (as src/server.mjs sent them). Fonts for the site come from Google Fonts.
const CSP = "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'";

// platform/ is its own app inside the SMARK repo (whose root has its own package-lock.json): pin the root here,
// so the standalone build is flat (.next/standalone/server.js), not nested under platform/.
const ROOT = path.dirname(fileURLToPath(import.meta.url));

const config: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  output: "standalone",
  // Caddy compresses everything but the /api/chat stream; Next's own gzip would buffer that stream's tokens
  compress: false,
  outputFileTracingRoot: ROOT,
  turbopack: { root: ROOT },
  poweredByHeader: false,
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/site/index.html" },
        // site assets are linked relatively from index.html (style.css, app.js, logo.svg …)
        { source: "/:file((?!site/)[^/]+\\.(?:css|js|svg|png|jpg|webp|mp4))", destination: "/site/:file" },
      ],
      afterFiles: PROXIED.flatMap((p) => [
        { source: `/api/${p}`, destination: `${SMARK_API}/api/${p}` },
        { source: `/api/${p}/:path*`, destination: `${SMARK_API}/api/${p}/:path*` },
      ]),
    };
  },
  async headers() {
    const common = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    ];
    return [
      { source: "/:path*", headers: [...common, { key: "X-Frame-Options", value: "DENY" }] },
      { source: "/", headers: [{ key: "Content-Security-Policy", value: CSP }, { key: "Cache-Control", value: "no-cache" }] },
      { source: "/site/:path*", headers: [{ key: "Content-Security-Policy", value: CSP }] },
    ];
  },
};
export default config;
