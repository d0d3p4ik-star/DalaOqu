import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { E, readBody, route } from "@/lib/server/api";
import { audit } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { emailSchema, fullNameSchema, publicUser } from "@/lib/server/users";

/** GET /api/v1/teacher/profile */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  const u = await prisma.user.findUniqueOrThrow({ where: { id: ctx.user.id }, select: { createdAt: true, lastLoginAt: true } });
  return { ...publicUser(ctx.user), createdAt: u.createdAt, lastLoginAt: u.lastLoginAt };
});

const body = z.object({ fullName: fullNameSchema.optional(), email: emailSchema.optional() }).strict();

/** PATCH /api/v1/teacher/profile — name and e-mail (username, role and school cannot be changed here). */
export const PATCH = route(async ({ req, ip }) => {
  const ctx = await requireTeacher();
  const b = await readBody(req, body);
  if (b.email && b.email !== ctx.user.email) {
    const taken = await prisma.user.findUnique({ where: { email: b.email }, select: { id: true } });
    if (taken) throw E.conflict("EMAIL_TAKEN", "E-mail already in use");
  }
  await prisma.user.update({ where: { id: ctx.user.id }, data: b });
  if (b.email && b.email !== ctx.user.email) {
    await audit({ actorId: ctx.user.id, action: "user.email_changed", targetType: "user", targetId: ctx.user.id, schoolId: ctx.schoolId, ip });
  }
  return { updated: true };
});
