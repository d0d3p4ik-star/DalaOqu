import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { syncRoom } from "@/lib/server/domain/rooms";

/** GET /api/v1/teacher/dashboard — overview numbers from the database (official exams only). */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const mine = { teacherId: ctx.user.id, schoolId: ctx.schoolId };
  const liveIds = await prisma.room.findMany({ where: { assessment: mine, status: { not: "ENDED" } }, select: { id: true } });
  await Promise.all(liveIds.map((r) => syncRoom(r.id)));
  const [assessments, activeRooms, endedRooms, students, results, activity, recentResults, problems] = await Promise.all([
    prisma.assessment.count({ where: { ...mine, deletedAt: null, isTemplate: false } }),
    prisma.room.findMany({
      where: { assessment: mine, status: { not: "ENDED" } },
      select: { id: true, code: true, status: true, assessment: { select: { title: true } }, _count: { select: { participants: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.room.count({ where: { assessment: mine, status: "ENDED" } }),
    prisma.student.count({ where: { schoolId: ctx.schoolId, archived: false, classes: { some: { class: { teacherId: ctx.user.id } } } } }),
    prisma.assessmentResult.aggregate({ where: { assessment: mine, isPractice: false }, _avg: { totalPoints: true, maxPoints: true }, _count: true }),
    prisma.activityLog.findMany({ where: { userId: ctx.user.id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, type: true, metadata: true, createdAt: true, entityType: true, entityId: true } }),
    prisma.assessmentResult.findMany({
      where: { assessment: mine, isPractice: false },
      select: { assessmentId: true, totalPoints: true, maxPoints: true, assessment: { select: { title: true, createdAt: true } } },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
    prisma.problem.count({ where: { authorId: ctx.user.id, deletedAt: null } }),
  ]);
  // average percentage per assessment (most recent 8) for the performance chart
  const byAssessment = new Map<string, { title: string; sum: number; n: number }>();
  for (const r of recentResults) {
    const e = byAssessment.get(r.assessmentId) ?? { title: r.assessment.title, sum: 0, n: 0 };
    e.sum += r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0;
    e.n++;
    byAssessment.set(r.assessmentId, e);
  }
  const avgPercent = recentResults.length
    ? recentResults.reduce((n, r) => n + (r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0), 0) / recentResults.length
    : null;
  return {
    totals: {
      assessments,
      activeRooms: activeRooms.length,
      students,
      completedExams: endedRooms,
      results: results._count,
      averagePercent: avgPercent,
      problems,
    },
    activeRooms: activeRooms.map((r) => ({ id: r.id, code: r.code, status: r.status, title: r.assessment.title, participants: r._count.participants })),
    performance: [...byAssessment.entries()].slice(0, 8).reverse().map(([id, e]) => ({ assessmentId: id, title: e.title, averagePercent: e.sum / e.n, participants: e.n })),
    activity,
  };
});
