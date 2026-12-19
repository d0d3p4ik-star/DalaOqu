import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";

/** Platform-wide statistics — every number comes from the database. */
export const GET = route(async () => {
  await requireSuperAdmin();
  const now = new Date();
  const [schools, teachers, studentsRoster, participants, activeAssessments, submissions, liveRooms, recent, last7] = await Promise.all([
    prisma.school.findMany({ select: { status: true, expiresAt: true } }),
    prisma.user.groupBy({ by: ["status"], where: { role: "TEACHER" }, _count: true }),
    prisma.student.count({ where: { archived: false } }),
    prisma.roomParticipant.count(),
    prisma.assessment.count({ where: { status: "PUBLISHED", deletedAt: null, isTemplate: false } }),
    prisma.submission.count(),
    prisma.room.count({ where: { status: { in: ["WAITING", "RUNNING", "PAUSED"] } } }),
    prisma.adminAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
    prisma.$queryRaw<{ day: Date; n: bigint }[]>`
      SELECT date_trunc('day', "createdAt") AS day, count(*)::bigint AS n
        FROM "Submission" WHERE "createdAt" > now() - interval '14 days'
       GROUP BY 1 ORDER BY 1`,
  ]);
  const eff = schools.map((s) => (s.status === "ACTIVE" && s.expiresAt && s.expiresAt < now ? "EXPIRED" : s.status));
  return {
    schools: {
      total: schools.length,
      active: eff.filter((s) => s === "ACTIVE").length,
      suspended: eff.filter((s) => s === "SUSPENDED").length,
      pending: eff.filter((s) => s === "PENDING").length,
      expired: eff.filter((s) => s === "EXPIRED").length,
    },
    teachers: {
      total: teachers.reduce((n, r) => n + r._count, 0),
      suspended: teachers.find((r) => r.status === "SUSPENDED")?._count ?? 0,
    },
    students: { roster: studentsRoster, examParticipants: participants },
    activeAssessments,
    liveRooms,
    totalSubmissions: submissions,
    submissionsByDay: last7.map((r) => ({ day: r.day, count: Number(r.n) })),
    recentActivity: recent.map((a) => ({
      id: a.id,
      action: a.action,
      actor: a.actorLabel,
      targetType: a.targetType,
      targetId: a.targetId,
      createdAt: a.createdAt,
    })),
  };
});
