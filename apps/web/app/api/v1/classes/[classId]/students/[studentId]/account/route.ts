import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { rateLimit } from "@/lib/server/rate-limit";
import { getOwnedClass, issueStudentAccount } from "@/lib/server/domain/classes";

/**
 * POST /api/v1/classes/:classId/students/:studentId/account — create a student login or
 * reset its password. The temporary password is returned once and must be changed at first login.
 */
export const POST = route<{ classId: string; studentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  await rateLimit(`student-account:${ctx.user.id}`, 100, 3600);
  const c = await getOwnedClass(ctx, params.classId);
  const member = await prisma.classStudent.findUnique({
    where: { classId_studentId: { classId: c.id, studentId: params.studentId } },
    select: { student: true },
  });
  if (!member) throw E.notFound("Student is not in this class");
  return prisma.$transaction((tx) => issueStudentAccount(tx, ctx, member.student));
});
