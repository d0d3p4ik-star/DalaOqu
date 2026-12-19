import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { E, noContent, readBody, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { classInputSchema, getOwnedClass } from "@/lib/server/domain/classes";

type P = { classId: string };

/** GET /api/v1/classes/:classId — class with roster and assigned assessments. */
export const GET = route<P>(async ({ params }) => {
  const ctx = await requireTeacher();
  const c = await getOwnedClass(ctx, params.classId);
  const [students, assessments] = await Promise.all([
    prisma.classStudent.findMany({
      where: { classId: c.id },
      orderBy: { student: { fullName: "asc" } },
      select: {
        addedAt: true,
        student: {
          select: { id: true, fullName: true, studentCode: true, email: true, userId: true, user: { select: { username: true, lastLoginAt: true } }, _count: { select: { participants: true } } },
        },
      },
    }),
    prisma.assessment.findMany({
      where: { classId: c.id, deletedAt: null },
      select: { id: true, title: true, status: true, mode: true, language: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return {
    ...c,
    students: students.map((s) => ({
      id: s.student.id,
      fullName: s.student.fullName,
      studentCode: s.student.studentCode,
      email: s.student.email,
      hasAccount: !!s.student.userId,
      username: s.student.user?.username ?? null,
      lastLoginAt: s.student.user?.lastLoginAt ?? null,
      examsTaken: s.student._count.participants,
      addedAt: s.addedAt,
    })),
    assessments,
  };
});

/** PATCH /api/v1/classes/:classId — rename / edit / archive. */
export const PATCH = route<P>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const c = await getOwnedClass(ctx, params.classId);
  const input = await readBody(req, classInputSchema.partial().extend({ archived: z.boolean().optional() }));
  if (input.name && input.name !== c.name) {
    const clash = await prisma.class.findUnique({ where: { teacherId_name: { teacherId: ctx.user.id, name: input.name } } });
    if (clash) throw E.conflict("CONFLICT", "Class name already used");
  }
  const updated = await prisma.class.update({ where: { id: c.id }, data: input });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: input.archived ? "class.archived" : "class.updated", entityType: "class", entityId: c.id });
  return updated;
});

/** DELETE /api/v1/classes/:classId — removes the class; students stay in the school roster, results are preserved. */
export const DELETE = route<P>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const c = await getOwnedClass(ctx, params.classId);
  await prisma.class.delete({ where: { id: c.id } });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "class.deleted", entityType: "class", entityId: c.id, metadata: { name: c.name } });
  return noContent();
});
