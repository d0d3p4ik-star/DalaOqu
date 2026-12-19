import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { created, E, readBody, readQuery, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { classInputSchema } from "@/lib/server/domain/classes";

/** GET /api/v1/classes — the teacher's classes. */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, z.object({ archived: z.enum(["true", "false", "all"]).default("false") }));
  const classes = await prisma.class.findMany({
    where: { teacherId: ctx.user.id, schoolId: ctx.schoolId, ...(q.archived === "all" ? {} : { archived: q.archived === "true" }) },
    orderBy: [{ archived: "asc" }, { name: "asc" }],
    include: { _count: { select: { students: true, assessments: true } } },
  });
  return classes.map(({ _count, ...c }) => ({ ...c, studentCount: _count.students, assessmentCount: _count.assessments }));
});

/** POST /api/v1/classes */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  const input = await readBody(req, classInputSchema);
  const exists = await prisma.class.findUnique({ where: { teacherId_name: { teacherId: ctx.user.id, name: input.name } } });
  if (exists) throw E.conflict("CONFLICT", "Class name already used");
  const c = await prisma.class.create({ data: { ...input, schoolId: ctx.schoolId, teacherId: ctx.user.id } });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "class.created", entityType: "class", entityId: c.id, metadata: { name: c.name } });
  return created(c);
});
