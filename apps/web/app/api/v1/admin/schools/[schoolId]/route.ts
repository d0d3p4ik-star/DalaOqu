import { prisma } from "@dalaoqu/database";
import { route, readBody, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";
import { getSchoolOr404, schoolCounts, schoolInputSchema, serializeKey, serializeSchool } from "@/lib/server/admin";
import { patchSchema } from "@/lib/server/patch";
import { deleteSchoolCascade } from "@/lib/server/domain/school-delete";
import { z } from "zod";

type P = { schoolId: string };

export const GET = route<P>(async ({ params }) => {
  await requireSuperAdmin();
  const s = await getSchoolOr404(params.schoolId);
  const [counts, teachers, keys, licenses, submissions, rooms] = await Promise.all([
    schoolCounts([s.id]),
    prisma.user.findMany({
      where: { schoolId: s.id, role: "TEACHER" },
      select: { id: true, fullName: true, email: true, username: true, status: true, lastLoginAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.accessKey.findMany({ where: { schoolId: s.id }, orderBy: { createdAt: "desc" }, include: { createdBy: { select: { fullName: true } } } }),
    prisma.license.findMany({ where: { schoolId: s.id }, orderBy: { createdAt: "desc" } }),
    prisma.submission.count({ where: { assessment: { schoolId: s.id } } }),
    prisma.room.count({ where: { assessment: { schoolId: s.id } } }),
  ]);
  return serializeSchool(s, {
    counts: { ...counts(s.id), submissions, rooms },
    teachers,
    keys: keys.map(serializeKey),
    licenses,
  });
});

export const PATCH = route<P>(async ({ req, params, ip }) => {
  const admin = await requireSuperAdmin();
  const before = await getSchoolOr404(params.schoolId);
  const body = await readBody(req, patchSchema(schoolInputSchema));
  if (body.slug && body.slug !== before.slug && (await prisma.school.findUnique({ where: { slug: body.slug } }))) {
    throw E.conflict("CONFLICT", "School identifier already used");
  }
  const s = await prisma.school.update({ where: { id: before.id }, data: body });
  const changed = Object.keys(body).filter((k) => JSON.stringify((before as Record<string, unknown>)[k]) !== JSON.stringify((s as Record<string, unknown>)[k]));
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "school.updated", targetType: "School", targetId: s.id, schoolId: s.id, metadata: { changed }, ip });
  return serializeSchool(s);
});

/**
 * DELETE /api/v1/admin/schools/:schoolId — permanently delete the school and all of
 * its data (teachers, students, classes, problems, exams, submissions, keys, licences).
 * Requires { confirmSlug } equal to the school's identifier. The audit log is kept.
 */
export const DELETE = route<P>(async ({ req, params, ip }) => {
  const admin = await requireSuperAdmin();
  const s = await getSchoolOr404(params.schoolId);
  const body = await readBody(req, z.object({ confirmSlug: z.string().trim().max(64) }), 1024);
  if (body.confirmSlug !== s.slug) throw E.unprocessable("VALIDATION_ERROR", "Confirmation does not match the school identifier", [{ path: "confirmSlug", message: "CONFIRM_MISMATCH" }]);
  const counts = await deleteSchoolCascade(s.id);
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "school.deleted", targetType: "School", targetId: s.id, schoolId: s.id, metadata: { name: s.name, slug: s.slug, deleted: counts }, ip });
  return { deleted: true, counts };
});
