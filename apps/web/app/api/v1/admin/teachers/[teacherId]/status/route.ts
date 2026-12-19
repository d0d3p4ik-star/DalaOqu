import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { revokeAllSessions } from "@/lib/server/session";
import { audit } from "@/lib/server/audit";

const schema = z.object({ status: z.enum(["ACTIVE", "SUSPENDED"]), reason: z.string().trim().max(500).optional() });

/** Suspend / reactivate a teacher. Suspension also revokes all of their sessions. */
export const PATCH = route<{ teacherId: string }>(async ({ req, params, ip }) => {
  const admin = await requireSuperAdmin();
  const body = await readBody(req, schema, 4096);
  const teacher = await prisma.user.findUnique({ where: { id: params.teacherId } });
  if (!teacher || teacher.role !== "TEACHER") throw E.notFound("Teacher not found");
  if (teacher.status === body.status) throw E.conflict("INVALID_TRANSITION", "Status unchanged");
  await prisma.user.update({ where: { id: teacher.id }, data: { status: body.status } });
  if (body.status === "SUSPENDED") await revokeAllSessions(teacher.id);
  await audit({
    actorId: admin.id,
    actorLabel: admin.email,
    action: body.status === "SUSPENDED" ? "teacher.suspended" : "teacher.reactivated",
    targetType: "User",
    targetId: teacher.id,
    schoolId: teacher.schoolId,
    metadata: { email: teacher.email, reason: body.reason ?? null },
    ip,
  });
  return { id: teacher.id, status: body.status };
});
