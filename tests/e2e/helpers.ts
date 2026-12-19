import { randomBytes } from "node:crypto";

export const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3199";

export interface Res<T = any> {
  status: number;
  body: T;
  text: string;
  headers: Headers;
}

/** Minimal HTTP client with its own cookie jar (one per simulated browser). */
export class Client {
  cookies = new Map<string, string>();
  constructor(public name = "client") {}

  async req<T = any>(method: string, path: string, body?: unknown, opts: { csrf?: boolean; headers?: Record<string, string> } = {}): Promise<Res<T>> {
    const headers: Record<string, string> = { ...opts.headers };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (opts.csrf !== false && method !== "GET") headers["x-dalaoqu-csrf"] = "1";
    if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    // "auth/login" → API call; "/login" → page
    const url = path.startsWith("http") ? path : path.startsWith("/") ? `${BASE}${path}` : `${BASE}/api/v1/${path}`;
    const r = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of r.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair!.indexOf("=");
      const k = pair!.slice(0, i).trim();
      const v = pair!.slice(i + 1).trim();
      if (!v || /max-age=0|expires=thu, 01 jan 1970/i.test(c)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    const text = await r.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    return { status: r.status, body: json, text, headers: r.headers };
  }
  get = <T = any>(p: string) => this.req<T>("GET", p);
  post = <T = any>(p: string, b: unknown = {}) => this.req<T>("POST", p, b);
  patch = <T = any>(p: string, b: unknown = {}) => this.req<T>("PATCH", p, b);
  put = <T = any>(p: string, b: unknown = {}) => this.req<T>("PUT", p, b);
  del = <T = any>(p: string) => this.req<T>("DELETE", p);
}

export const uid = () => randomBytes(6).toString("hex");
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function until<T>(fn: () => Promise<T>, pred: (v: T) => boolean, timeoutMs = 90_000, stepMs = 700): Promise<T> {
  const t0 = Date.now();
  let last: T;
  do {
    last = await fn();
    if (pred(last)) return last;
    await sleep(stepMs);
  } while (Date.now() - t0 < timeoutMs);
  throw new Error(`condition not met in ${timeoutMs} ms; last value: ${JSON.stringify(last!).slice(0, 500)}`);
}
