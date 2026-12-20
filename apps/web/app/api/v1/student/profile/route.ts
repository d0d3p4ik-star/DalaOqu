import { LOCALES } from "@/lib/i18n/config";
import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readBody, route } from "@/lib/server/api";
import { requireStudentRecord } from "@/lib/server/domain/student-portal";

/** GET /api/v1/student/profile */
export const GET = route(async () => {
  const { user, student } = await requireStudentRecord();
  return {
    fullName: student.fullName,
    username: user.username,
    studentCode: student.studentCode,
    school: user.school?.name ?? null,
    locale: user.locale,
  };
});

/** PATCH /api/v1/student/profile — only the interface language; names are managed by the teacher. */
export const PATCH = route(async ({ req }) => {
  const { user } = await requireStudentRecord();
  const b = await readBody(req, z.object({ locale: z.enum(LOCALES) }).strict());
  await prisma.user.update({ where: { id: user.id }, data: { locale: b.locale } });
  return { locale: b.locale };
});
