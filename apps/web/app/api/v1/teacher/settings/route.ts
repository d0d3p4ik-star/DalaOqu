import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { patchSchema } from "@/lib/server/patch";

const teacherSettingsSchema = z.object({
  defaultLanguage: z.enum(["CPP", "PYTHON"]).default("CPP"),
  defaultDurationMinutes: z.number().int().min(1).max(600).default(40),
  defaultAttempts: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(5), z.literal(10), z.null()]).default(3),
  monitorSound: z.boolean().default(false),
});

function parse(raw: unknown) {
  const r = teacherSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : teacherSettingsSchema.parse({});
}

/** GET /api/v1/teacher/settings — personal defaults for new assessments. */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { settings: true, locale: true } });
  return { ...parse(u.settings), locale: u.locale };
});

/** PATCH /api/v1/teacher/settings */
export const PATCH = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const patch = await readBody(req, patchSchema(teacherSettingsSchema, { strict: true }));
  const u = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { settings: true } });
  const next = { ...parse(u.settings), ...patch };
  await prisma.user.update({ where: { id: ctx.user.id }, data: { settings: next as Prisma.InputJsonValue } });
  return next;
});
