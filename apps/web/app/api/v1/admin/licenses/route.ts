import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, created, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";
import { dateish } from "@/lib/server/admin";

export const GET = route(async () => {
  await requireSuperAdmin();
  const items = await prisma.license.findMany({
    include: { school: { select: { id: true, name: true, status: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const now = new Date();
  return {
    items: items.map((l) => ({ ...l, effectiveStatus: l.status === "ACTIVE" && l.expiresAt && l.expiresAt < now ? "EXPIRED" : l.status })),
  };
});

const licenseSchema = z.object({
  schoolId: z.string().min(1).max(40),
  type: z.enum(["TRIAL", "BASIC", "STANDARD", "ENTERPRISE"]),
  maxTeachers: z.number().int().min(1).max(10000).nullable().optional(),
  maxStudents: z.number().int().min(1).max(1000000).nullable().optional(),
  startsAt: dateish.optional(),
  expiresAt: dateish.optional(),
  notes: z.string().max(1000).nullable().optional(),
  syncSchoolExpiry: z.boolean().default(true),
});

export const POST = route(async ({ req, ip }) => {
  const admin = await requireSuperAdmin();
  const body = await readBody(req, licenseSchema, 8192);
  const school = await prisma.school.findUnique({ where: { id: body.schoolId } });
  if (!school) throw E.notFound("School not found");
  const lic = await prisma.$transaction(async (tx) => {
    // a school has one active license at a time
    await tx.license.updateMany({ where: { schoolId: school.id, status: "ACTIVE" }, data: { status: "EXPIRED" } });
    const l = await tx.license.create({
      data: {
        schoolId: school.id,
        type: body.type,
        maxTeachers: body.maxTeachers ?? null,
        maxStudents: body.maxStudents ?? null,
        startsAt: body.startsAt ?? new Date(),
        expiresAt: body.expiresAt ?? null,
        notes: body.notes ?? null,
      },
    });
    if (body.syncSchoolExpiry) await tx.school.update({ where: { id: school.id }, data: { expiresAt: body.expiresAt ?? null } });
    await audit({ actorId: admin.id, actorLabel: admin.email, action: "license.created", targetType: "License", targetId: l.id, schoolId: school.id, metadata: { type: l.type, expiresAt: l.expiresAt }, ip }, tx);
    return l;
  });
  return created(lic);
});
