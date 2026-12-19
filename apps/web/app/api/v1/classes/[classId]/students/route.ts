import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { E, readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { addStudents, getOwnedClass, studentInputSchema, teacherStudentWhere } from "@/lib/server/domain/classes";

const body = z
  .object({
    /** New or existing (matched by student code) roster students. */
    students: z.array(studentInputSchema).max(500).default([]),
    /** Existing roster students visible to the teacher. */
    studentIds: z.array(z.string().max(40)).max(500).default([]),
    /** Also create STUDENT logins (temporary passwords are returned once). */
    createAccounts: z.boolean().default(false),
  })
  .refine((b) => b.students.length + b.studentIds.length > 0, { message: "EMPTY", path: ["students"] });

/** POST /api/v1/classes/:classId/students */
export const POST = route<{ classId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const c = await getOwnedClass(ctx, params.classId);
  if (c.archived) throw E.conflict("CONFLICT", "Class is archived");
  const b = await readBody(req, body, 512 * 1024);
  if (b.studentIds.length) {
    const visible = await prisma.student.findMany({ where: { id: { in: b.studentIds }, ...teacherStudentWhere(ctx) }, select: { id: true } });
    if (visible.length !== new Set(b.studentIds).size) throw E.notFound("Student not found");
    await prisma.classStudent.createMany({ data: visible.map((s) => ({ classId: c.id, studentId: s.id })), skipDuplicates: true });
  }
  const res = b.students.length ? await addStudents(ctx, c.id, b.students, b.createAccounts) : { added: 0, studentIds: [], credentials: [] };
  return { added: res.added + b.studentIds.length, credentials: res.credentials };
});
