import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher, requireUser } from "@/lib/server/rbac";
import { topicAnalytics } from "@/lib/server/domain/analytics";

/**
 * GET /api/v1/analytics/overview — teacher: own official exams; Super Admin: platform aggregates
 * (counts only, no student-level data).
 */
export const GET = route(async () => {
  const user = await requireUser({ roles: ["TEACHER", "SUPER_ADMIN"] });
  if (user.role === "SUPER_ADMIN") {
    const [results, verdicts, bySchool] = await Promise.all([
      prisma.assessmentResult.aggregate({ where: { isPractice: false }, _count: true }),
      prisma.submission.groupBy({ by: ["verdict"], _count: true }),
      prisma.assessment.groupBy({ by: ["schoolId"], where: { deletedAt: null, isTemplate: false }, _count: true }),
    ]);
    return {
      scope: "platform",
      results: results._count,
      verdicts: Object.fromEntries(verdicts.map((v) => [v.verdict, v._count])),
      assessmentsPerSchool: bySchool.map((b) => ({ schoolId: b.schoolId, assessments: b._count })),
    };
  }
  const ctx = await requireTeacher();
  const mine = { teacherId: ctx.user.id, schoolId: ctx.schoolId };
  const [results, verdicts, assessments] = await Promise.all([
    prisma.assessmentResult.findMany({
      where: { assessment: mine, isPractice: false },
      select: { totalPoints: true, maxPoints: true, assessmentId: true, assessment: { select: { title: true } }, createdAt: true },
    }),
    prisma.submission.groupBy({ by: ["verdict"], where: { assessment: mine, attemptRefunded: false }, _count: true }),
    prisma.assessment.count({ where: { ...mine, deletedAt: null, isTemplate: false } }),
  ]);
  const per = new Map<string, { title: string; values: number[]; last: Date }>();
  for (const r of results) {
    const e = per.get(r.assessmentId) ?? { title: r.assessment.title, values: [], last: r.createdAt };
    e.values.push(r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0);
    if (r.createdAt > e.last) e.last = r.createdAt;
    per.set(r.assessmentId, e);
  }
  const all = results.map((r) => (r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0));
  return {
    scope: "teacher",
    assessments,
    results: results.length,
    averagePercent: all.length ? all.reduce((a, b) => a + b, 0) / all.length : null,
    completionByAssessment: [...per.entries()]
      .sort((a, b) => a[1].last.getTime() - b[1].last.getTime())
      .map(([id, e]) => ({ assessmentId: id, title: e.title, participants: e.values.length, averagePercent: e.values.reduce((a, b) => a + b, 0) / e.values.length })),
    verdicts: Object.fromEntries(verdicts.map((v) => [v.verdict, v._count])),
    topics: await topicAnalytics({ participant: { room: { assessment: mine } } }),
  };
});
