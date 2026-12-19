import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, ApiError, E } from "@/lib/server/api";
import { requireUser } from "@/lib/server/rbac";
import { hashPassword, passwordSchema, verifyPassword } from "@/lib/server/password";
import { revokeAllSessions } from "@/lib/server/session";
import { rateLimit } from "@/lib/server/rate-limit";
import { audit } from "@/lib/server/audit";
import { homeFor } from "@/lib/server/users";

const schema = z
  .object({
    currentPassword: z.string().min(1).max(256),
    newPassword: passwordSchema,
    newPasswordConfirm: z.string(),
  })
  .refine((d) => d.newPassword === d.newPasswordConfirm, { message: "PASSWORD_MISMATCH", path: ["newPasswordConfirm"] })
  .refine((d) => d.newPassword !== d.currentPassword, { message: "PASSWORD_REUSED", path: ["newPassword"] });

export const POST = route(async ({ req, ip }) => {
  const me = await requireUser({ allowPendingPasswordChange: true });
  await rateLimit(`pwchange:${me.id}`, 10, 900);
  const body = await readBody(req, schema, 8 * 1024);
  const user = await prisma.user.findUniqueOrThrow({ where: { id: me.id } });
  if (!(await verifyPassword(user.passwordHash, body.currentPassword))) {
    throw new ApiError(401, "INVALID_CREDENTIALS", "Current password is incorrect");
  }
  if (user.role === "SUPER_ADMIN" && body.newPassword === process.env.SUPER_ADMIN_INITIAL_PASSWORD) {
    throw E.unprocessable("VALIDATION_ERROR", "Choose a password different from the bootstrap password");
  }
  await prisma.user.update({
    where: { id: me.id },
    data: { passwordHash: await hashPassword(body.newPassword), mustChangePassword: false },
  });
  await revokeAllSessions(me.id, me.sessionId);
  await audit({ actorId: me.id, actorLabel: me.email, action: "auth.password_changed", targetType: "User", targetId: me.id, schoolId: me.schoolId, ip });
  return { changed: true, redirect: homeFor(me.role) };
});
