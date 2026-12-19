import "server-only";
import { prisma } from "@dalaoqu/database";
import { ApiError } from "./api";

/**
 * Fixed-window rate limiter backed by PostgreSQL (no in-memory state, so it
 * works across serverless instances). Atomic via INSERT … ON CONFLICT.
 */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<void> {
  const rows = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "windowStart", "expiresAt")
    VALUES (${key}, 1, now(), now() + (${windowSec}::int * interval '1 second'))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."expiresAt" <= now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimitBucket"."expiresAt" <= now() THEN now() ELSE "RateLimitBucket"."windowStart" END,
      "expiresAt" = CASE WHEN "RateLimitBucket"."expiresAt" <= now()
        THEN now() + (${windowSec}::int * interval '1 second') ELSE "RateLimitBucket"."expiresAt" END
    RETURNING "count"`;
  if (Math.random() < 0.01) {
    prisma.$executeRaw`DELETE FROM "RateLimitBucket" WHERE "expiresAt" < now() - interval '1 hour'`.catch(() => {});
  }
  if ((rows[0]?.count ?? 0) > limit) {
    throw new ApiError(429, "RATE_LIMITED", "Too many requests, please slow down");
  }
}
