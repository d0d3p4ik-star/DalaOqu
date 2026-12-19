import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";

/** GET /api/v1/school/teachers — colleagues in the same school (names and public counts only). */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const rows = await prisma.user.findMany({
    where: { schoolId: ctx.schoolId, role: "TEACHER", status: "ACTIVE" },
    orderBy: { fullName: "asc" },
    select: { id: true, fullName: true, _count: { select: { problems: { where: { status: "PUBLISHED", deletedAt: null } } } } },
  });
  return rows.map((r) => ({ id: r.id, fullName: r.fullName, publishedProblems: r._count.problems, isMe: r.id === ctx.user.id }));
});
