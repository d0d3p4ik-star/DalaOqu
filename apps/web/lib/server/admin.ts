import "server-only";
import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { E } from "./api";
import { effectiveSchoolStatus } from "./session";
import { keyState } from "./keys";
import { decryptSecret } from "./crypto";

export const dateish = z
  .union([z.string().datetime({ offset: true }), z.string().regex(/^\d{4}-\d{2}-\d{2}$/), z.null()])
  .transform((v) => (v ? new Date(v) : null));

export const schoolInputSchema = z.object({
  name: z.string().trim().min(2).max(160),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(48)
    .regex(/^[a-z0-9-]+$/, "Only a-z, 0-9 and -"),
  city: z.string().trim().min(1).max(80),
  country: z.string().trim().min(1).max(80),
  contactEmail: z.string().trim().toLowerCase().email().max(200),
  expiresAt: dateish.optional(),
  notes: z.string().max(2000).nullable().optional(),
  requireRegisteredStudents: z.boolean().optional(),
});

export async function getSchoolOr404(id: string) {
  const school = await prisma.school.findUnique({ where: { id } });
  if (!school) throw E.notFound("School not found");
  return school;
}

export function serializeSchool(
  s: {
    id: string;
    name: string;
    slug: string;
    city: string;
    country: string;
    contactEmail: string;
    status: "PENDING" | "ACTIVE" | "SUSPENDED" | "EXPIRED";
    expiresAt: Date | null;
    notes: string | null;
    requireRegisteredStudents: boolean;
    createdAt: Date;
  },
  extra: Record<string, unknown> = {},
) {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    city: s.city,
    country: s.country,
    contactEmail: s.contactEmail,
    status: s.status,
    effectiveStatus: effectiveSchoolStatus(s),
    expiresAt: s.expiresAt,
    notes: s.notes,
    requireRegisteredStudents: s.requireRegisteredStudents,
    createdAt: s.createdAt,
    ...extra,
  };
}

/** Never include keyHash in any response. */
function revealKey(blob: string | null | undefined): string | null {
  if (!blob) return null;
  try {
    return decryptSecret(blob);
  } catch {
    return null; // e.g. SESSION_SECRET was rotated
  }
}

export function serializeKey(k: {
  id: string;
  type: string;
  schoolId: string;
  keyHint: string;
  keyCiphertext?: string | null;
  createdAt: Date;
  expiresAt: Date | null;
  maxActivations: number | null;
  activations: number;
  status: string;
  description: string | null;
  revokedAt: Date | null;
  school?: { name: string } | null;
  createdBy?: { fullName: string } | null;
}) {
  return {
    id: k.id,
    type: k.type,
    schoolId: k.schoolId,
    schoolName: k.school?.name ?? null,
    hint: k.keyHint,
    /** Full key for the Super Admin; null for keys created before keys were stored encrypted. */
    rawKey: revealKey(k.keyCiphertext),
    createdAt: k.createdAt,
    createdBy: k.createdBy?.fullName ?? null,
    expiresAt: k.expiresAt,
    maxActivations: k.maxActivations,
    activations: k.activations,
    status: keyState(k),
    description: k.description,
    revokedAt: k.revokedAt,
  };
}

export async function schoolCounts(schoolIds: string[]) {
  const [teachers, students, assessments] = await Promise.all([
    prisma.user.groupBy({ by: ["schoolId"], where: { role: "TEACHER", schoolId: { in: schoolIds } }, _count: true }),
    prisma.student.groupBy({ by: ["schoolId"], where: { schoolId: { in: schoolIds }, archived: false }, _count: true }),
    prisma.assessment.groupBy({ by: ["schoolId"], where: { schoolId: { in: schoolIds }, deletedAt: null }, _count: true }),
  ]);
  const m = (rows: { schoolId: string | null; _count: number }[]) => new Map(rows.map((r) => [r.schoolId, r._count]));
  const tm = m(teachers);
  const sm = m(students);
  const am = m(assessments);
  return (id: string) => ({ teachers: tm.get(id) ?? 0, students: sm.get(id) ?? 0, assessments: am.get(id) ?? 0 });
}
