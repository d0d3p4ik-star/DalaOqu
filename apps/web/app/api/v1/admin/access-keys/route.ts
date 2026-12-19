import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody, readQuery, created, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { generateAccessKey } from "@/lib/server/keys";
import { audit } from "@/lib/server/audit";
import { encryptSecret } from "@/lib/server/crypto";
import { dateish, serializeKey } from "@/lib/server/admin";

const listQ = z.object({
  schoolId: z.string().max(40).optional(),
  type: z.enum(["SCHOOL_ACCESS", "TEACHER_INVITATION"]).optional(),
});

export const GET = route(async ({ req }) => {
  await requireSuperAdmin();
  const f = readQuery(req, listQ);
  const keys = await prisma.accessKey.findMany({
    where: { ...(f.schoolId ? { schoolId: f.schoolId } : {}), ...(f.type ? { type: f.type } : {}) },
    include: { school: { select: { name: true } }, createdBy: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return { items: keys.map(serializeKey) };
});

const createSchema = z.object({
  type: z.enum(["SCHOOL_ACCESS", "TEACHER_INVITATION"]),
  schoolId: z.string().min(1).max(40),
  expiresAt: dateish.optional(),
  maxActivations: z.number().int().min(1).max(10000).nullable().optional(),
  description: z.string().trim().max(300).optional(),
  count: z.number().int().min(1).max(50).default(1),
});

/**
 * Generate one or more keys. Lookups use the SHA-256 hash; the raw key is also
 * stored encrypted (AES-256-GCM) so the Super Admin can view it again later.
 */
export const POST = route(async ({ req, ip }) => {
  const admin = await requireSuperAdmin();
  const body = await readBody(req, createSchema, 8192);
  const school = await prisma.school.findUnique({ where: { id: body.schoolId } });
  if (!school) throw E.notFound("School not found");
  if (body.expiresAt && body.expiresAt <= new Date()) throw E.unprocessable("VALIDATION_ERROR", "Expiry must be in the future");
  // default: invitations are single-use; school keys unlimited unless set
  const max = body.maxActivations !== undefined ? body.maxActivations : body.type === "TEACHER_INVITATION" ? 1 : null;

  const results: { raw: string; key: ReturnType<typeof serializeKey> }[] = [];
  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < body.count; i++) {
      const g = generateAccessKey(body.type);
      const k = await tx.accessKey.create({
        data: {
          type: body.type,
          schoolId: school.id,
          keyHash: g.hash,
          keyHint: g.hint,
          keyCiphertext: encryptSecret(g.raw),
          createdById: admin.id,
          expiresAt: body.expiresAt ?? null,
          maxActivations: max,
          description: body.description ?? null,
        },
        include: { school: { select: { name: true } }, createdBy: { select: { fullName: true } } },
      });
      results.push({ raw: g.raw, key: serializeKey(k) });
      await audit({ actorId: admin.id, actorLabel: admin.email, action: "key.generated", targetType: "AccessKey", targetId: k.id, schoolId: school.id, metadata: { keyType: body.type, maxActivations: max, hint: g.hint }, ip }, tx);
    }
  });
  return created({ keys: results.map((r) => ({ ...r.key, rawKey: r.raw })), notice: "Keys can be viewed again by the Super Admin." });
});
