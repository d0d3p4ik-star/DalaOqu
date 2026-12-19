import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, readQuery, created, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";
import { schoolCounts, schoolInputSchema, serializeSchool } from "@/lib/server/admin";

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "ACTIVE", "SUSPENDED", "EXPIRED"]).optional(),
});

export const GET = route(async ({ req }) => {
  await requireSuperAdmin();
  const q = readQuery(req, listQuery);
  const schools = await prisma.school.findMany({
    where: {
      ...(q.q ? { OR: [{ name: { contains: q.q, mode: "insensitive" } }, { slug: { contains: q.q.toLowerCase() } }, { city: { contains: q.q, mode: "insensitive" } }] } : {}),
    },
    include: { licenses: { where: { status: "ACTIVE" }, orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  const counts = await schoolCounts(schools.map((s) => s.id));
  const items = schools
    .map((s) => serializeSchool(s, { license: s.licenses[0] ? { type: s.licenses[0].type, expiresAt: s.licenses[0].expiresAt } : null, counts: counts(s.id) }))
    .filter((s) => !q.status || s.effectiveStatus === q.status);
  return { items };
});

const createSchema = schoolInputSchema.extend({
  status: z.enum(["PENDING", "ACTIVE"]).default("PENDING"),
  licenseType: z.enum(["TRIAL", "BASIC", "STANDARD", "ENTERPRISE"]).optional(),
  maxTeachers: z.number().int().min(1).max(10000).nullable().optional(),
  maxStudents: z.number().int().min(1).max(1000000).nullable().optional(),
});

export const POST = route(async ({ req, ip }) => {
  const admin = await requireSuperAdmin();
  const body = await readBody(req, createSchema);
  if (await prisma.school.findUnique({ where: { slug: body.slug } })) throw E.conflict("CONFLICT", "School identifier already used");
  const school = await prisma.$transaction(async (tx) => {
    const s = await tx.school.create({
      data: {
        name: body.name,
        slug: body.slug,
        city: body.city,
        country: body.country,
        contactEmail: body.contactEmail,
        status: body.status,
        expiresAt: body.expiresAt ?? null,
        notes: body.notes ?? null,
        requireRegisteredStudents: body.requireRegisteredStudents ?? false,
      },
    });
    if (body.licenseType) {
      await tx.license.create({
        data: {
          schoolId: s.id,
          type: body.licenseType,
          maxTeachers: body.maxTeachers ?? null,
          maxStudents: body.maxStudents ?? null,
          expiresAt: body.expiresAt ?? null,
        },
      });
    }
    await audit({ actorId: admin.id, actorLabel: admin.email, action: "school.created", targetType: "School", targetId: s.id, schoolId: s.id, metadata: { name: s.name, slug: s.slug, licenseType: body.licenseType ?? null }, ip }, tx);
    return s;
  });
  return created(serializeSchool(school));
});
