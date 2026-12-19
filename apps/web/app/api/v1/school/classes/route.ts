import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";

/** GET /api/v1/school/classes — class names across the school (no rosters of other teachers). */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const rows = await prisma.class.findMany({
    where: { schoolId: ctx.schoolId, archived: false },
    orderBy: { name: "asc" },
    select: { id: true, name: true, gradeLevel: true, teacherId: true, teacher: { select: { fullName: true } }, _count: { select: { students: true } } },
  });
  return rows.map((c) => ({ id: c.id, name: c.name, gradeLevel: c.gradeLevel, teacher: c.teacher.fullName, studentCount: c._count.students, isMine: c.teacherId === ctx.user.id }));
});
