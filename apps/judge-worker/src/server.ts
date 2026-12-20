import http from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { judgeJobRequestSchema, WORKER_AUTH } from "@dalaoqu/shared";
import { assertConfig, config } from "./config";
import { JobQueue } from "./queue";

assertConfig();
// the secret is kept in memory only; judged programs get a minimal, explicit environment
delete process.env.JUDGE_WORKER_SECRET;
const queue = new JobQueue();

function send(res: http.ServerResponse, status: number, body: unknown) {
  const json = JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(json);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let len = 0;
    req.on("data", (c: Buffer) => {
      len += c.length;
      if (len > config.maxBodyBytes) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** HMAC-SHA256(secret, METHOD \n PATH \n TIMESTAMP \n BODY) with a ±5 min replay window. */
function authorized(req: http.IncomingMessage, path: string, body: string): boolean {
  const ts = String(req.headers[WORKER_AUTH.timestampHeader] ?? "");
  const sig = String(req.headers[WORKER_AUTH.signatureHeader] ?? "");
  if (!/^\d{10,16}$/.test(ts) || !/^[a-f0-9]{64}$/.test(sig)) return false;
  if (Math.abs(Date.now() - Number(ts)) > WORKER_AUTH.maxSkewMs) return false;
  const expected = createHmac("sha256", config.secret).update(`${req.method}\n${path}\n${ts}\n${body}`).digest("hex");
  return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://worker");
  const path = url.pathname;
  try {
    // "/" too: PaaS health checks (e.g. EthioDeploy) probe the root path by default
    if ((req.method === "GET" || req.method === "HEAD") && (path === "/health" || path === "/")) {
      return send(res, 200, {
        status: "ok",
        version: config.version,
        ...queue.stats,
        sandbox: config.unsafeLocal ? "unsafe-local" : "container",
        languages: ["CPP", "PYTHON"],
      });
    }
    if (!path.startsWith("/internal/v1/jobs")) return send(res, 404, { error: "NOT_FOUND" });

    const body = req.method === "POST" ? await readBody(req) : "";
    if (!authorized(req, path, body)) return send(res, 401, { error: "UNAUTHORIZED" });

    if (req.method === "POST" && path === "/internal/v1/jobs") {
      let json: unknown;
      try {
        json = JSON.parse(body);
      } catch {
        return send(res, 400, { error: "MALFORMED_JSON" });
      }
      const parsed = judgeJobRequestSchema.safeParse(json);
      if (!parsed.success) {
        return send(res, 422, { error: "VALIDATION_ERROR", details: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) });
      }
      const r = queue.enqueue(parsed.data);
      if (r === "full") return send(res, 503, { error: "QUEUE_FULL" });
      if (r === "duplicate") return send(res, 409, { error: "DUPLICATE_JOB", jobId: parsed.data.jobId });
      return send(res, 202, { jobId: parsed.data.jobId, state: "queued" });
    }

    const m = path.match(/^\/internal\/v1\/jobs\/([a-zA-Z0-9_-]{1,64})(\/cancel)?$/);
    if (m) {
      if (req.method === "GET" && !m[2]) {
        const st = queue.get(m[1]!);
        return st ? send(res, 200, st) : send(res, 404, { error: "NOT_FOUND" });
      }
      if (req.method === "POST" && m[2]) {
        return send(res, queue.cancel(m[1]!) ? 200 : 409, { jobId: m[1] });
      }
    }
    return send(res, 404, { error: "NOT_FOUND" });
  } catch (e) {
    if ((e as Error).message === "PAYLOAD_TOO_LARGE") return send(res, 413, { error: "PAYLOAD_TOO_LARGE" });
    console.error("[worker] request error", e);
    return send(res, 500, { error: "INTERNAL_ERROR" });
  }
});

server.requestTimeout = 30_000;
// 0.0.0.0: PaaS routers (EthioDeploy, etc.) reach the container over IPv4
server.listen(config.port, "0.0.0.0", () => {
  console.log(
    `[worker] DalaOqu Judge Worker ${config.version} on :${config.port} — sandbox=${config.unsafeLocal ? "UNSAFE-LOCAL (development only)" : "container"} concurrency=${config.concurrency}`,
  );
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}
