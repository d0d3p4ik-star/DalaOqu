import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, ApiError, E } from "@/lib/server/api";
import { requireUser } from "@/lib/server/rbac";
import { decryptSecret, encryptSecret } from "@/lib/server/crypto";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "@/lib/server/totp";
import { verifyPassword } from "@/lib/server/password";
import { rateLimit } from "@/lib/server/rate-limit";
import { audit } from "@/lib/server/audit";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("setup") }),
  z.object({ action: z.literal("enable"), code: z.string().trim().regex(/^\d{6}$/) }),
  z.object({ action: z.literal("disable"), password: z.string().min(1).max(256), code: z.string().trim().regex(/^\d{6}$/) }),
]);

/** TOTP two-factor authentication (recommended for the Super Admin). */
export const POST = route(async ({ req, ip }) => {
  const me = await requireUser();
  await rateLimit(`mfa:${me.id}`, 10, 600);
  const body = await readBody(req, schema, 4 * 1024);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });

  if (body.action === "setup") {
    if (user.mfaEnabled) throw E.conflict("CONFLICT", "MFA already enabled");
    const secret = generateTotpSecret();
    await prisma.user.update({ where: { id: me.id }, data: { mfaPendingSecretEnc: encryptSecret(secret) } });
    return { secret, otpauthUrl: otpauthUrl(secret, user.email) };
  }
  if (body.action === "enable") {
    if (!user.mfaPendingSecretEnc) throw E.badRequest("Run setup first");
    const secret = decryptSecret(user.mfaPendingSecretEnc);
    if (!verifyTotp(secret, body.code)) throw new ApiError(422, "MFA_INVALID", "Invalid code");
    await prisma.user.update({ where: { id: me.id }, data: { mfaEnabled: true, mfaSecretEnc: user.mfaPendingSecretEnc, mfaPendingSecretEnc: null } });
    await audit({ actorId: me.id, actorLabel: me.email, action: "auth.mfa_enabled", targetType: "User", targetId: me.id, schoolId: me.schoolId, ip });
    return { enabled: true };
  }
  if (!user.mfaEnabled || !user.mfaSecretEnc) throw E.badRequest("MFA not enabled");
  if (!(await verifyPassword(user.passwordHash, body.password))) throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid password");
  if (!verifyTotp(decryptSecret(user.mfaSecretEnc), body.code)) throw new ApiError(422, "MFA_INVALID", "Invalid code");
  await prisma.user.update({ where: { id: me.id }, data: { mfaEnabled: false, mfaSecretEnc: null } });
  await audit({ actorId: me.id, actorLabel: me.email, action: "auth.mfa_disabled", targetType: "User", targetId: me.id, schoolId: me.schoolId, ip });
  return { enabled: false };
});
