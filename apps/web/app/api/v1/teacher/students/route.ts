import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { teacherStudentWhere } from "@/lib/server/domain/classes";

/** GET /api/v1/teacher/students — students in the teacher's classes (or created by the teacher). */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, z.object({ q: z.string().trim().max(100).optional(), classId: z.string().max(40).optional() }));
  const rows = await prisma.student.findMany({
    where: {
      ...teacherStudentWhere(ctx),
      archived: false,
      ...(q.classId ? { classes: { some: { classId: q.classId, class: { teacherId: ctx.user.id } } } } : {}),
      ...(q.q ? { OR: [{ fullName: { contains: q.q, mode: "insensitive" } }, { studentCode: { contains: q.q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { fullName: "asc" },
    take: 1000,
    select: {
      id: true,
      fullName: true,
      studentCode: true,
      email: true,
      userId: true,
      classes: { where: { class: { teacherId: ctx.user.id } }, select: { class: { select: { id: true, name: true } } } },
      _count: { select: { participants: true } },
    },
  });
  return rows.map((s) => ({
    id: s.id,
    fullName: s.fullName,
    studentCode: s.studentCode,
    email: s.email,
    hasAccount: !!s.userId,
    classes: s.classes.map((c) => c.class),
    examsTaken: s._count.participants,
  }));
});
