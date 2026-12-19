import { prisma } from "@dalaoqu/database";
import { E, noContent, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedClass } from "@/lib/server/domain/classes";

/** DELETE /api/v1/classes/:classId/students/:studentId — removes membership only; exam history is preserved. */
export const DELETE = route<{ classId: string; studentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const c = await getOwnedClass(ctx, params.classId);
  const res = await prisma.classStudent.deleteMany({ where: { classId: c.id, studentId: params.studentId } });
  if (res.count === 0) throw E.notFound("Student is not in this class");
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "class.student_removed", entityType: "class", entityId: c.id });
  return noContent();
});
