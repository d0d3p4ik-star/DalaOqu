import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";
import { dateish } from "@/lib/server/admin";

const patchSchema = z.object({
  type: z.enum(["TRIAL", "BASIC", "STANDARD", "ENTERPRISE"]).optional(),
  status: z.enum(["ACTIVE", "EXPIRED", "REVOKED"]).optional(),
  maxTeachers: z.number().int().min(1).max(10000).nullable().optional(),
  maxStudents: z.number().int().min(1).max(1000000).nullable().optional(),
  expiresAt: dateish.optional(),
  notes: z.string().max(1000).nullable().optional(),
});

export const PATCH = route<{ licenseId: string }>(async ({ req, params, ip }) => {
  const admin = await requireSuperAdmin();
  const body = await readBody(req, patchSchema, 8192);
  const lic = await prisma.license.findUnique({ where: { id: params.licenseId } });
  if (!lic) throw E.notFound("License not found");
  const updated = await prisma.license.update({ where: { id: lic.id }, data: body });
  if (body.expiresAt !== undefined && updated.status === "ACTIVE") {
    await prisma.school.update({ where: { id: lic.schoolId }, data: { expiresAt: body.expiresAt } });
  }
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "license.updated", targetType: "License", targetId: lic.id, schoolId: lic.schoolId, metadata: { changed: Object.keys(body) }, ip });
  return updated;
});
