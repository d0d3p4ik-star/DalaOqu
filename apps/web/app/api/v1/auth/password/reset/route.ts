import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, E } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { sha256 } from "@/lib/server/crypto";
import { hashPassword, passwordSchema } from "@/lib/server/password";
import { revokeAllSessions } from "@/lib/server/session";
import { audit } from "@/lib/server/audit";

const schema = z
  .object({ token: z.string().min(20).max(200), newPassword: passwordSchema, newPasswordConfirm: z.string() })
  .refine((d) => d.newPassword === d.newPasswordConfirm, { message: "PASSWORD_MISMATCH", path: ["newPasswordConfirm"] });

export const POST = route(async ({ req, ip }) => {
  await rateLimit(`reset:ip:${ip ?? "unknown"}`, 10, 900);
  const body = await readBody(req, schema, 8 * 1024);
  const record = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(body.token) }, include: { user: true } });
  if (!record || record.usedAt || record.expiresAt < new Date() || record.user.status !== "ACTIVE") {
    throw E.unprocessable("INVALID_RESET_TOKEN", "Reset link is invalid or expired");
  }
  const consumed = await prisma.passwordResetToken.updateMany({
    where: { id: record.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  if (consumed.count !== 1) throw E.unprocessable("INVALID_RESET_TOKEN", "Reset link already used");
  await prisma.user.update({
    where: { id: record.userId },
    data: {
      passwordHash: await hashPassword(body.newPassword),
      // the bootstrap admin keeps the forced change only if never changed
      mustChangePassword: false,
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  await revokeAllSessions(record.userId);
  await audit({ actorId: record.userId, actorLabel: record.user.email, action: "auth.password_reset", targetType: "User", targetId: record.userId, schoolId: record.user.schoolId, ip });
  return { reset: true };
});
