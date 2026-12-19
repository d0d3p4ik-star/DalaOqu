import "server-only";

/** Server-only environment access. Secrets are never exposed via NEXT_PUBLIC_*. */
function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const env = {
  get sessionSecret() {
    const v = req("SESSION_SECRET");
    if (v.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
    return v;
  },
  /** Public base URL. On Vercel without an explicit value, the deployment's own URL is used. */
  get appUrl() {
    // production: the stable public domain; previews: the branch / deployment URL
    const vercelHost =
      (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) ||
      process.env.VERCEL_BRANCH_URL ||
      process.env.VERCEL_URL;
    const v = process.env.NEXT_PUBLIC_APP_URL || (vercelHost ? `https://${vercelHost}` : "http://localhost:3000");
    return v.replace(/\/$/, "");
  },
  get isProd() {
    return process.env.NODE_ENV === "production";
  },
  /** Secure cookies everywhere except plain-http local development. */
  get secureCookies() {
    return process.env.VERCEL === "1" || (process.env.NEXT_PUBLIC_APP_URL ?? "").startsWith("https://");
  },
  get geminiKey() {
    return process.env.GEMINI_API_KEY || null;
  },
  get geminiModel() {
    return process.env.GEMINI_MODEL || "gemini-2.5-flash";
  },
  get judgeUrl() {
    return process.env.JUDGE_WORKER_URL ? process.env.JUDGE_WORKER_URL.replace(/\/$/, "") : null;
  },
  get judgeSecret() {
    return process.env.JUDGE_WORKER_SECRET || null;
  },
};
