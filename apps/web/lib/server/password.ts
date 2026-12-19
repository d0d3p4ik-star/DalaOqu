import "server-only";
import { hash, verify } from "@node-rs/argon2";
import { z } from "zod";

// OWASP-recommended Argon2id parameters (19 MiB, t=2, p=1).
const ARGON_OPTS = { algorithm: 2 /* Argon2id */, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(plain: string): Promise<string> {
  return hash(plain, ARGON_OPTS);
}

export async function verifyPassword(hashStr: string, plain: string): Promise<boolean> {
  try {
    return await verify(hashStr, plain);
  } catch {
    return false;
  }
}

/** A dummy hash used to equalise timing when the user does not exist. */
let dummyHash: Promise<string> | null = null;
export async function burnPasswordCheck(plain: string) {
  dummyHash ??= hashPassword("dalaoqu-timing-equaliser");
  await verifyPassword(await dummyHash, plain);
}

export const passwordSchema = z
  .string()
  .min(10, "PASSWORD_TOO_SHORT")
  .max(128, "PASSWORD_TOO_LONG")
  .refine((p) => /[A-Za-zА-Яа-яЁёӘәҒғҚқҢңӨөҰұҮүҺһІі]/.test(p) && /\d/.test(p), "PASSWORD_TOO_WEAK");
