import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";

/** GET /api/v1/school/statistics — aggregate counts for the teacher's school. */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const s = { schoolId: ctx.schoolId };
  const [teachers, students, classes, problems, assessments, rooms, submissions] = await Promise.all([
    prisma.user.count({ where: { ...s, role: "TEACHER", status: "ACTIVE" } }),
    prisma.student.count({ where: { ...s, archived: false } }),
    prisma.class.count({ where: { ...s, archived: false } }),
    prisma.problem.count({ where: { ...s, status: "PUBLISHED", deletedAt: null } }),
    prisma.assessment.count({ where: { ...s, deletedAt: null, isTemplate: false } }),
    prisma.room.count({ where: { assessment: s } }),
    prisma.submission.count({ where: { assessment: s } }),
  ]);
  return { teachers, students, classes, publishedProblems: problems, assessments, rooms, submissions };
});
