import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";

/** GET /api/v1/school — the teacher's own school (no notes, keys or licence internals). */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const s = await prisma.school.findUniqueOrThrow({
    where: { id: ctx.schoolId },
    select: { id: true, name: true, slug: true, city: true, country: true, contactEmail: true, status: true, expiresAt: true, requireRegisteredStudents: true, createdAt: true },
  });
  return { ...s, effectiveStatus: ctx.user.school?.effectiveStatus ?? s.status };
});

/**
 * PATCH /api/v1/school — school records are managed by the platform's Super Admin
 * (there is no school-admin role). Teachers receive 403.
 */
export const PATCH = route(async () => {
  await requireTeacher();
  throw E.forbidden("FORBIDDEN", "School details are managed by the platform administrator");
});
