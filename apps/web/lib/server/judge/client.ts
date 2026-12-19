import "server-only";
import {
  judgeJobStatusSchema,
  workerHealthSchema,
  WORKER_AUTH,
  type JudgeJobRequest,
  type JudgeJobStatus,
  type WorkerHealth,
} from "@dalaoqu/shared";
import { hmacSha256 } from "../crypto";
import { env } from "../env";

export class JudgeUnavailableError extends Error {}

/**
 * Authenticated web → worker HTTP call. Every request carries a timestamp and
 * an HMAC-SHA256 signature over method, path, timestamp and body; the shared
 * secret itself is never transmitted.
 */
async function workerFetch(method: "GET" | "POST", path: string, body?: unknown, timeoutMs = 6000): Promise<Response> {
  const base = env.judgeUrl;
  const secret = env.judgeSecret;
  if (!base || !secret) throw new JudgeUnavailableError("Judge worker is not configured");
  const payload = body === undefined ? "" : JSON.stringify(body);
  const ts = Date.now().toString();
  const signature = hmacSha256(secret, `${method}\n${path}\n${ts}\n${payload}`);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(`${base}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        [WORKER_AUTH.timestampHeader]: ts,
        [WORKER_AUTH.signatureHeader]: signature,
      },
      body: body === undefined ? undefined : payload,
      signal: ctrl.signal,
      cache: "no-store",
    });
  } catch (e) {
    throw new JudgeUnavailableError(e instanceof Error ? e.message : "worker unreachable");
  } finally {
    clearTimeout(timer);
  }
}

export async function workerHealth(): Promise<WorkerHealth | null> {
  if (!env.judgeUrl) return null;
  try {
    const res = await fetch(`${env.judgeUrl}/health`, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const parsed = workerHealthSchema.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function submitToWorker(req: JudgeJobRequest): Promise<void> {
  const res = await workerFetch("POST", "/internal/v1/jobs", req, 8000);
  if (res.status === 202 || res.status === 200 || res.status === 409) return; // 409 = already queued (idempotent)
  const text = await res.text().catch(() => "");
  if (res.status >= 500 || res.status === 429 || res.status === 503) throw new JudgeUnavailableError(`worker ${res.status}`);
  throw new Error(`Worker rejected job (${res.status}): ${text.slice(0, 300)}`);
}

/** Returns null when the worker does not know the job (e.g. it restarted). */
export async function getWorkerJob(jobId: string): Promise<JudgeJobStatus | null> {
  const res = await workerFetch("GET", `/internal/v1/jobs/${encodeURIComponent(jobId)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new JudgeUnavailableError(`worker ${res.status}`);
  // validate the worker's response before trusting any of it
  return judgeJobStatusSchema.parse(await res.json());
}

export async function cancelWorkerJob(jobId: string): Promise<void> {
  await workerFetch("POST", `/internal/v1/jobs/${encodeURIComponent(jobId)}/cancel`, {}).catch(() => {});
}
