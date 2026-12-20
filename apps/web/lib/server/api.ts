import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { Prisma } from "@dalaoqu/database";

/** Error codes returned by the API (`error.code`). Documented in docs/api/errors.md. */
export type ErrorCode =
  | "BAD_REQUEST"
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "CSRF_FAILED"
  | "NOT_FOUND"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "SERVICE_UNAVAILABLE"
  | "INVALID_CREDENTIALS"
  | "ACCOUNT_LOCKED"
  | "ACCOUNT_SUSPENDED"
  | "MFA_REQUIRED"
  | "MFA_INVALID"
  | "PASSWORD_CHANGE_REQUIRED"
  | "INVALID_SCHOOL_KEY"
  | "INVALID_INVITATION_KEY"
  | "KEY_SCHOOL_MISMATCH"
  | "SCHOOL_SUSPENDED"
  | "SCHOOL_NOT_ACTIVE"
  | "EMAIL_TAKEN"
  | "USERNAME_TAKEN"
  | "INVALID_RESET_TOKEN"
  | "ROOM_NOT_FOUND"
  | "ROOM_CLOSED"
  | "ROOM_ACTIVE"
  | "ROOM_NOT_RUNNING"
  | "INVALID_TRANSITION"
  | "REGISTRATION_REQUIRED"
  | "NOT_IN_CLASS"
  | "ATTEMPT_LIMIT_REACHED"
  | "ALREADY_SOLVED"
  | "SUBMISSION_PENDING"
  | "PROBLEM_NOT_READY"
  | "ASSESSMENT_NOT_READY"
  | "ASSESSMENT_LOCKED"
  | "JUDGE_UNAVAILABLE"
  | "AI_UNAVAILABLE"
  | "AI_BUSY"
  | "AI_INVALID_OUTPUT";

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const E = {
  badRequest: (msg = "Invalid request", details?: unknown) => new ApiError(400, "BAD_REQUEST", msg, details),
  unauthenticated: () => new ApiError(401, "UNAUTHENTICATED", "Authentication required"),
  forbidden: (code: ErrorCode = "FORBIDDEN", msg = "Not allowed") => new ApiError(403, code, msg),
  notFound: (msg = "Resource not found") => new ApiError(404, "NOT_FOUND", msg),
  conflict: (code: ErrorCode = "CONFLICT", msg = "Conflict") => new ApiError(409, code, msg),
  unprocessable: (code: ErrorCode, msg: string, details?: unknown) => new ApiError(422, code, msg, details),
  unavailable: (code: ErrorCode = "SERVICE_UNAVAILABLE", msg = "Service unavailable") => new ApiError(503, code, msg),
};

function errorJson(status: number, code: string, message: string, details: unknown = []) {
  return NextResponse.json({ success: false, error: { code, message, details } }, { status });
}

export function toErrorResponse(e: unknown): NextResponse {
  if (e instanceof ApiError) return errorJson(e.status, e.code, e.message, e.details ?? []);
  if (e instanceof ZodError) {
    return errorJson(
      422,
      "VALIDATION_ERROR",
      "Invalid request",
      e.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  }
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2002") return errorJson(409, "CONFLICT", "Resource already exists", { target: e.meta?.target ?? null });
    if (e.code === "P2025") return errorJson(404, "NOT_FOUND", "Resource not found");
  }
  console.error("[api] unhandled error", e);
  return errorJson(500, "INTERNAL_ERROR", "Internal server error");
}

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}
export const created = <T>(data: T) => ok(data, 201);
export const noContent = () => new NextResponse(null, { status: 204 });

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF defence for cookie-authenticated mutations: cookies are SameSite=Lax,
 * the request must carry the custom `x-dalaoqu-csrf` header (impossible for
 * cross-site HTML forms and blocked by CORS for cross-origin scripts), and the
 * Origin header — when present — must match the host.
 */
function checkCsrf(req: NextRequest) {
  if (req.headers.get("x-dalaoqu-csrf") !== "1") throw E.forbidden("CSRF_FAILED", "Missing CSRF header");
  const origin = req.headers.get("origin");
  if (origin) {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      /* invalid */
    }
    if (!host || originHost !== host) throw E.forbidden("CSRF_FAILED", "Cross-origin request rejected");
  }
}

export function clientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim().slice(0, 64);
  return req.headers.get("x-real-ip")?.slice(0, 64) ?? null;
}

export interface RouteCtx<P> {
  req: NextRequest;
  params: P;
  ip: string | null;
}

type Params = Record<string, string>;

/** Wraps a route handler with CSRF checks, JSON envelope and uniform error mapping. */
export function route<P extends Params = Params>(fn: (ctx: RouteCtx<P>) => Promise<unknown>) {
  return async (req: NextRequest, context: { params: Promise<P> }) => {
    try {
      if (MUTATING.has(req.method)) checkCsrf(req);
      const result = await fn({ req, params: (await context?.params) ?? ({} as P), ip: clientIp(req) });
      if (result instanceof Response) return result;
      return ok(result ?? null);
    } catch (e) {
      return toErrorResponse(e);
    }
  };
}

/** Read and validate a JSON body with a size limit. */
export async function readBody<T>(req: NextRequest, schema: ZodType<T>, maxBytes = 256 * 1024): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body too large");
  const text = await req.text();
  if (Buffer.byteLength(text, "utf8") > maxBytes) throw new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body too large");
  let json: unknown = {};
  if (text.trim()) {
    try {
      json = JSON.parse(text);
    } catch {
      throw E.badRequest("Malformed JSON body");
    }
  }
  return schema.parse(json);
}

export function readQuery<T>(req: NextRequest, schema: ZodType<T>): T {
  const obj: Record<string, string> = {};
  req.nextUrl.searchParams.forEach((v, k) => {
    obj[k] = v;
  });
  return schema.parse(obj);
}

export function csvResponse(filename: string, csv: string) {
  return new NextResponse("\uFEFF" + csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename.replace(/[^a-zA-Z0-9._-]/g, "_")}"`,
      "cache-control": "no-store",
    },
  });
}
