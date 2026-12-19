import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, ApiError, E } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { burnPasswordCheck, verifyPassword } from "@/lib/server/password";
import { createSession } from "@/lib/server/session";
import { audit } from "@/lib/server/audit";
import { decryptSecret } from "@/lib/server/crypto";
import { verifyTotp } from "@/lib/server/totp";
import { homeFor } from "@/lib/server/users";

const schema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(200),
  password: z.string().min(1).max(256),
  mfaCode: z.string().trim().max(10).optional(),
});

const MAX_FAILURES = 8;
const LOCK_MINUTES = 10;

export const POST = route(async ({ req, ip }) => {
  const body = await readBody(req, schema, 8 * 1024);
  await rateLimit(`login:ip:${ip ?? "unknown"}`, 60, 300);
  await rateLimit(`login:id:${body.identifier}`, 20, 900);

  const user = await prisma.user.findFirst({
    where: { OR: [{ email: body.identifier }, { username: body.identifier }] },
  });
  if (!user) {
    await burnPasswordCheck(body.password);
    await audit({ action: "auth.login_failed", metadata: { reason: "unknown_identifier" }, ip });
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid credentials");
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw E.forbidden("ACCOUNT_LOCKED", "Account temporarily locked");
  }

  const fail = async (reason: string) => {
    const count = user.failedLoginCount + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: count >= MAX_FAILURES ? 0 : count,
        lockedUntil: count >= MAX_FAILURES ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
      },
    });
    await audit({ actorId: user.id, actorLabel: user.email, action: "auth.login_failed", targetType: "User", targetId: user.id, schoolId: user.schoolId, metadata: { reason, locked: count >= MAX_FAILURES }, ip });
  };

  if (!(await verifyPassword(user.passwordHash, body.password))) {
    await fail("bad_password");
    throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid credentials");
  }
  if (user.status !== "ACTIVE") {
    await audit({ actorId: user.id, actorLabel: user.email, action: "auth.login_blocked", targetType: "User", targetId: user.id, schoolId: user.schoolId, metadata: { reason: "suspended" }, ip });
    throw E.forbidden("ACCOUNT_SUSPENDED", "Account suspended");
  }
  if (user.mfaEnabled && user.mfaSecretEnc) {
    if (!body.mfaCode) throw new ApiError(401, "MFA_REQUIRED", "Two-factor code required");
    if (!verifyTotp(decryptSecret(user.mfaSecretEnc), body.mfaCode)) {
      await fail("bad_mfa");
      throw new ApiError(401, "MFA_INVALID", "Invalid two-factor code");
    }
  }

  await prisma.user.update({ where: { id: user.id }, data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: new Date() } });
  await createSession(user, { ip, userAgent: req.headers.get("user-agent") });
  await audit({ actorId: user.id, actorLabel: user.email, action: "auth.login_success", targetType: "User", targetId: user.id, schoolId: user.schoolId, ip });

  return {
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    redirect: user.mustChangePassword ? "/account/password" : homeFor(user.role),
  };
});
