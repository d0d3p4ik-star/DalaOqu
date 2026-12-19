import os from "node:os";
import path from "node:path";

export const config = {
  // PaaS hosts (e.g. EthioDeploy) inject PORT and route traffic to it, so PORT wins.
  port: Number(process.env.PORT ?? process.env.JUDGE_PORT ?? 4100),
  secret: process.env.JUDGE_WORKER_SECRET ?? "",
  concurrency: Math.max(1, Math.min(16, Number(process.env.JUDGE_CONCURRENCY ?? 2))),
  maxQueue: Number(process.env.JUDGE_MAX_QUEUE ?? 500),
  maxBodyBytes: 24 * 1024 * 1024,
  /** Finished job results are kept for this long so the web app can fetch them. */
  resultTtlMs: 30 * 60_000,
  workDir: path.resolve(process.env.JUDGE_WORK_DIR ?? path.join(os.tmpdir(), "dalaoqu-judge")),
  /**
   * Local development without Docker/Linux (e.g. Windows). Runs code with only
   * a wall-clock timeout and output cap — NOT a sandbox. Refused in production.
   */
  unsafeLocal: process.env.JUDGE_UNSAFE_LOCAL_MODE === "true",
  gpp: process.env.JUDGE_GPP_PATH || "g++",
  python: process.env.JUDGE_PYTHON_PATH || (process.platform === "win32" ? "python" : "python3"),
  /**
   * Container mode: when the worker runs as root (with a minimal capability set),
   * every concurrent job slot executes untrusted code as its own unprivileged UID
   * (base + slot), so judged programs cannot read the worker's memory/environment
   * (JUDGE_WORKER_SECRET) or other jobs' files.
   */
  sandboxUidBase: Number(process.env.JUDGE_SANDBOX_UID_BASE ?? 20000),
  separateUsers: process.env.JUDGE_UNSAFE_LOCAL_MODE !== "true" && typeof process.getuid === "function" && process.getuid() === 0,
  /** Optional: wrap execution in `unshare -rn` (new user+net namespace → no network). */
  netIsolation: process.env.JUDGE_NET_ISOLATION === "unshare",
  version: "1.0.0",
};

export function assertConfig() {
  if (config.secret.length < 32) {
    throw new Error("JUDGE_WORKER_SECRET must be set (32+ characters)");
  }
  if (config.unsafeLocal && process.env.NODE_ENV === "production") {
    throw new Error("JUDGE_UNSAFE_LOCAL_MODE cannot be used in production");
  }
  if (!config.unsafeLocal && !config.separateUsers) {
    console.warn(
      "[worker] WARNING: running as a non-root user — judged programs share this UID and could read the worker's environment. Run the provided Docker image (root + minimal capabilities) for per-job user separation.",
    );
  }
  if (!config.unsafeLocal && process.platform !== "linux") {
    throw new Error("The sandboxed runner requires Linux (use the Docker image). For local dev on other OSes set JUDGE_UNSAFE_LOCAL_MODE=true.");
  }
}
