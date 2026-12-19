import "server-only";
import type { AccessKeyType, Prisma } from "@dalaoqu/database";
import { randomCode, sha256 } from "./crypto";

const PREFIX: Record<AccessKeyType, string> = {
  SCHOOL_ACCESS: "DALA-SCH",
  TEACHER_INVITATION: "DALA-TCH",
};

export function normalizeKey(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, "");
}

export function hashKey(raw: string): string {
  return sha256(`dalaoqu-access-key:${normalizeKey(raw)}`);
}

/**
 * Generate an access key: DALA-SCH-XXXX-XXXX-XXXX-XXXX (16 chars from a
 * 31-symbol alphabet ≈ 79 bits, crypto.randomInt). Only the hash and a short
 * non-secret hint are stored; the raw key is returned exactly once.
 */
export function generateAccessKey(type: AccessKeyType): { raw: string; hash: string; hint: string } {
  const groups = Array.from({ length: 4 }, () => randomCode(4));
  const raw = `${PREFIX[type]}-${groups.join("-")}`;
  return { raw, hash: hashKey(raw), hint: `${PREFIX[type]}-${groups[0]}-••••` };
}

/**
 * Atomically consume one activation. The UPDATE's WHERE clause re-checks
 * status, expiry and the limit inside the statement, so concurrent
 * redemptions can never exceed maxActivations (a CHECK constraint backs this).
 * Returns false if the key can no longer be redeemed.
 */
export async function consumeActivation(tx: Prisma.TransactionClient, keyId: string): Promise<boolean> {
  const n = await tx.$executeRaw`
    UPDATE "AccessKey"
       SET "activations" = "activations" + 1,
           "status" = CASE WHEN "maxActivations" IS NOT NULL AND "activations" + 1 >= "maxActivations"
                           THEN 'EXHAUSTED'::"AccessKeyStatus" ELSE "status" END
     WHERE "id" = ${keyId}
       AND "status" = 'ACTIVE'::"AccessKeyStatus"
       AND ("expiresAt" IS NULL OR "expiresAt" > now())
       AND ("maxActivations" IS NULL OR "activations" < "maxActivations")`;
  return n === 1;
}

export type KeyState = "ACTIVE" | "REVOKED" | "EXHAUSTED" | "EXPIRED";

export function keyState(k: { status: string; expiresAt: Date | null }, now = new Date()): KeyState {
  if (k.status === "REVOKED") return "REVOKED";
  if (k.status === "EXHAUSTED") return "EXHAUSTED";
  if (k.expiresAt && k.expiresAt <= now) return "EXPIRED";
  return "ACTIVE";
}
