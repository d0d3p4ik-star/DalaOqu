import { prisma } from "@dalaoqu/database";
import { route, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { hashPassword } from "@/lib/server/password";
import { randomCode } from "@/lib/server/crypto";
import { revokeAllSessions } from "@/lib/server/session";
import { audit } from "@/lib/server/audit";

/**
 * Administrative password reset (fallback when e-mail delivery is not
 * configured). Returns a one-time temporary password exactly once; the
 * teacher must change it at next login.
 */
export const POST = route<{ teacherId: string }>(async ({ params, ip }) => {
  const admin = await requireSuperAdmin();
  const teacher = await prisma.user.findUnique({ where: { id: params.teacherId } });
  if (!teacher || teacher.role !== "TEACHER") throw E.notFound("Teacher not found");
  const temp = `${randomCode(4)}-${randomCode(4)}-${randomCode(4)}-7`;
  await prisma.user.update({
    where: { id: teacher.id },
    data: { passwordHash: await hashPassword(temp), mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
  });
  await revokeAllSessions(teacher.id);
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "teacher.password_reset_by_admin", targetType: "User", targetId: teacher.id, schoolId: teacher.schoolId, ip });
  return { temporaryPassword: temp };
});
