import "server-only";
import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { parseCsv } from "@dalaoqu/shared";
import { E } from "../api";
import { audit, logActivity } from "../audit";
import { randomCode, randomDigits } from "../crypto";
import { hashPassword } from "../password";
import type { TeacherCtx } from "../rbac";

export const classInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  gradeLevel: z.string().trim().max(20).nullable().optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

export const studentInputSchema = z.object({
  fullName: z.string().trim().min(2, "NAME_TOO_SHORT").max(120, "NAME_TOO_LONG"),
  studentCode: z
    .string()
    .trim()
    .max(40, "CODE_TOO_LONG")
    .regex(/^[\p{L}\p{N}_.\-/]*$/u, "CODE_INVALID")
    .optional()
    .transform((v) => (v ? v : undefined)),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(200)
    .optional()
    .transform((v) => (v ? v : undefined))
    .pipe(z.string().email("EMAIL_INVALID").optional()),
});
export type StudentInput = z.infer<typeof studentInputSchema>;

export async function getOwnedClass(ctx: TeacherCtx, classId: string) {
  const c = await prisma.class.findFirst({ where: { id: classId, teacherId: ctx.user.id, schoolId: ctx.schoolId } });
  if (!c) throw E.notFound("Class not found");
  return c;
}

/** Students a teacher may see: in one of their classes or created by them (same school). */
export function teacherStudentWhere(ctx: TeacherCtx): Prisma.StudentWhereInput {
  return {
    schoolId: ctx.schoolId,
    OR: [{ createdById: ctx.user.id }, { classes: { some: { class: { teacherId: ctx.user.id } } } }],
  };
}

export async function getVisibleStudent(ctx: TeacherCtx, studentId: string) {
  const s = await prisma.student.findFirst({ where: { id: studentId, ...teacherStudentWhere(ctx) } });
  if (!s) throw E.notFound("Student not found");
  return s;
}

export interface IssuedCredential {
  studentId: string;
  fullName: string;
  username: string;
  temporaryPassword: string;
}

function tempPassword() {
  // letters + digits guaranteed; shown once to the teacher, must be changed on first login
  return `${randomCode(4)}-${randomCode(4)}-${randomDigits(2)}`;
}

/** Create (or reset) a STUDENT login for a roster student. Returns the one-time credentials. */
export async function issueStudentAccount(
  tx: Prisma.TransactionClient,
  ctx: TeacherCtx,
  student: { id: string; fullName: string; email: string | null; userId: string | null },
): Promise<IssuedCredential> {
  const password = tempPassword();
  const passwordHash = await hashPassword(password);
  if (student.userId) {
    const u = await tx.user.update({
      where: { id: student.userId },
      data: { passwordHash, mustChangePassword: true, failedLoginCount: 0, lockedUntil: null },
    });
    await tx.session.deleteMany({ where: { userId: u.id } });
    await audit({ actorId: ctx.user.id, action: "student.password_reset", targetType: "user", targetId: u.id, schoolId: ctx.schoolId }, tx);
    return { studentId: student.id, fullName: student.fullName, username: u.username, temporaryPassword: password };
  }
  let username = "";
  for (let i = 0; i < 8; i++) {
    const candidate = `s${randomDigits(6)}`;
    if (!(await tx.user.findUnique({ where: { username: candidate }, select: { id: true } }))) {
      username = candidate;
      break;
    }
  }
  if (!username) throw E.conflict("CONFLICT", "Could not allocate a username");
  const emailTaken = student.email ? await tx.user.findUnique({ where: { email: student.email }, select: { id: true } }) : null;
  const email = student.email && !emailTaken ? student.email : `${username}@students.dalaoqu.invalid`;
  const u = await tx.user.create({
    data: {
      email,
      username,
      fullName: student.fullName,
      passwordHash,
      role: "STUDENT",
      schoolId: ctx.schoolId,
      mustChangePassword: true,
    },
  });
  await tx.student.update({ where: { id: student.id }, data: { userId: u.id } });
  await audit({ actorId: ctx.user.id, action: "student.account_created", targetType: "user", targetId: u.id, schoolId: ctx.schoolId }, tx);
  return { studentId: student.id, fullName: student.fullName, username, temporaryPassword: password };
}

/** Add roster students to a class, creating roster entries as needed (matched by student code). */
export async function addStudents(ctx: TeacherCtx, classId: string, rows: StudentInput[], createAccounts: boolean) {
  return prisma.$transaction(
    async (tx) => {
      const credentials: IssuedCredential[] = [];
      const ids: string[] = [];
      for (const r of rows) {
        let student = r.studentCode
          ? await tx.student.findUnique({ where: { schoolId_studentCode: { schoolId: ctx.schoolId, studentCode: r.studentCode } } })
          : null;
        if (!student) {
          student = await tx.student.create({
            data: { schoolId: ctx.schoolId, fullName: r.fullName, studentCode: r.studentCode ?? null, email: r.email ?? null, createdById: ctx.user.id },
          });
        } else if (student.archived) {
          student = await tx.student.update({ where: { id: student.id }, data: { archived: false } });
        }
        ids.push(student.id);
        if (createAccounts && !student.userId) credentials.push(await issueStudentAccount(tx, ctx, student));
      }
      await tx.classStudent.createMany({ data: ids.map((studentId) => ({ classId, studentId })), skipDuplicates: true });
      await logActivity(
        { schoolId: ctx.schoolId, userId: ctx.user.id, type: "class.students_added", entityType: "class", entityId: classId, metadata: { count: ids.length } },
        tx,
      );
      return { added: ids.length, studentIds: ids, credentials };
    },
    { timeout: 60_000 },
  );
}

export interface ImportRow {
  line: number;
  fullName: string;
  studentCode: string | null;
  email: string | null;
  errors: string[];
}

const HEADER_HINTS = /^(full\s*name|student\s*name|name|student|фио|имя|ученик|аты|оқушы|аты-жөні)/i;

/** Parse and validate a CSV roster (columns: full name, student code, email). Nothing is written. */
export function previewCsvImport(csv: string): { rows: ImportRow[]; valid: StudentInput[] } {
  const table = parseCsv(csv);
  if (table.length && HEADER_HINTS.test(table[0]![0]?.trim() ?? "")) table.shift();
  if (table.length > 500) throw E.unprocessable("VALIDATION_ERROR", "Too many rows (max 500)", [{ path: "csv", message: "TOO_MANY_ROWS" }]);
  const seenCodes = new Set<string>();
  const rows: ImportRow[] = [];
  const valid: StudentInput[] = [];
  table.forEach((cells, i) => {
    const raw = { fullName: cells[0] ?? "", studentCode: cells[1] ?? "", email: cells[2] ?? "" };
    const parsed = studentInputSchema.safeParse(raw);
    const errors = parsed.success ? [] : parsed.error.issues.map((x) => x.message);
    const code = parsed.success ? parsed.data.studentCode : undefined;
    if (code) {
      if (seenCodes.has(code)) errors.push("DUPLICATE_CODE");
      seenCodes.add(code);
    }
    rows.push({ line: i + 1, fullName: raw.fullName.trim(), studentCode: raw.studentCode.trim() || null, email: raw.email.trim() || null, errors });
    if (parsed.success && errors.length === 0) valid.push(parsed.data);
  });
  return { rows, valid };
}

/** Per-class performance from official (non-practice) results of the class's students. */
export async function classStatistics(ctx: TeacherCtx, classId: string) {
  const members = await prisma.classStudent.findMany({ where: { classId }, select: { studentId: true, student: { select: { fullName: true } } } });
  const studentIds = members.map((m) => m.studentId);
  const results = await prisma.assessmentResult.findMany({
    where: { isPractice: false, participant: { studentId: { in: studentIds } }, assessment: { teacherId: ctx.user.id } },
    select: {
      totalPoints: true,
      maxPoints: true,
      solvedCount: true,
      assessmentId: true,
      createdAt: true,
      assessment: { select: { title: true } },
      participant: { select: { studentId: true } },
    },
    orderBy: { createdAt: "asc" },
  });
  const pct = (r: { totalPoints: number; maxPoints: number }) => (r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0);
  const byStudent = new Map<string, number[]>();
  const byAssessment = new Map<string, { title: string; values: number[] }>();
  for (const r of results) {
    const sid = r.participant.studentId!;
    byStudent.set(sid, [...(byStudent.get(sid) ?? []), pct(r)]);
    const a = byAssessment.get(r.assessmentId) ?? { title: r.assessment.title, values: [] };
    a.values.push(pct(r));
    byAssessment.set(r.assessmentId, a);
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    studentCount: studentIds.length,
    resultCount: results.length,
    averagePercent: avg(results.map(pct)),
    students: members
      .map((m) => ({ studentId: m.studentId, fullName: m.student.fullName, exams: byStudent.get(m.studentId)?.length ?? 0, averagePercent: avg(byStudent.get(m.studentId) ?? []) }))
      .sort((a, b) => (b.averagePercent ?? -1) - (a.averagePercent ?? -1)),
    assessments: [...byAssessment.entries()].map(([id, a]) => ({ assessmentId: id, title: a.title, participants: a.values.length, averagePercent: avg(a.values) })),
  };
}
