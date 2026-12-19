import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readQuery } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";

const q = z.object({ q: z.string().trim().max(100).optional(), schoolId: z.string().max(40).optional() });

/** Student roster across schools (names and aggregate counts only — no exam content). */
export const GET = route(async ({ req }) => {
  await requireSuperAdmin();
  const f = readQuery(req, q);
  const [students, bySchool] = await Promise.all([
    prisma.student.findMany({
      where: {
        archived: false,
        ...(f.schoolId ? { schoolId: f.schoolId } : {}),
        ...(f.q ? { OR: [{ fullName: { contains: f.q, mode: "insensitive" } }, { studentCode: { contains: f.q, mode: "insensitive" } }] } : {}),
      },
      select: {
        id: true,
        fullName: true,
        studentCode: true,
        createdAt: true,
        userId: true,
        school: { select: { id: true, name: true } },
        _count: { select: { classes: true, participants: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 500,
    }),
    prisma.student.groupBy({ by: ["schoolId"], where: { archived: false }, _count: true }),
  ]);
  const participantsTotal = await prisma.roomParticipant.count();
  return {
    items: students.map((s) => ({
      id: s.id,
      fullName: s.fullName,
      studentCode: s.studentCode,
      hasAccount: !!s.userId,
      school: s.school,
      classes: s._count.classes,
      examsTaken: s._count.participants,
      createdAt: s.createdAt,
    })),
    totals: { roster: bySchool.reduce((n, r) => n + r._count, 0), examParticipants: participantsTotal },
  };
});
