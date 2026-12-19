import type { NextConfig } from "next";
import path from "node:path";
import { loadEnvConfig } from "@next/env";

// Monorepo: a single `.env` lives at the repository root.
const repoRoot = path.resolve(process.cwd(), "../..");
// forceReload: @next/env caches the first call (made by Next for apps/web), which would
// otherwise silently skip the repository-root .env. Real environment variables still win.
loadEnvConfig(repoRoot, process.env.NODE_ENV !== "production", { info: () => {}, error: console.error }, true);

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  transpilePackages: ["@dalaoqu/shared", "@dalaoqu/database"],
  serverExternalPackages: ["@node-rs/argon2", "@prisma/client"],
  poweredByHeader: false,
  // separate build output for the isolated end-to-end test server (scripts/run-e2e.mjs)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  outputFileTracingRoot: repoRoot,
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default nextConfig;
