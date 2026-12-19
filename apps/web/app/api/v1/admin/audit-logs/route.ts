import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readQuery } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";

const q = z.object({
  action: z.string().max(80).optional(),
  schoolId: z.string().max(40).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(40).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

/** Read-only, cursor-paginated audit log (rows are append-only at the DB level). */
export const GET = route(async ({ req }) => {
  await requireSuperAdmin();
  const f = readQuery(req, q);
  const rows = await prisma.adminAuditLog.findMany({
    where: {
      ...(f.action ? { action: { startsWith: f.action } } : {}),
      ...(f.schoolId ? { schoolId: f.schoolId } : {}),
      ...(f.q ? { OR: [{ actorLabel: { contains: f.q, mode: "insensitive" } }, { targetId: f.q }] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: f.limit + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
  });
  const hasMore = rows.length > f.limit;
  const items = rows.slice(0, f.limit);
  const schoolIds = [...new Set(items.map((r) => r.schoolId).filter(Boolean))] as string[];
  const schools = await prisma.school.findMany({ where: { id: { in: schoolIds } }, select: { id: true, name: true } });
  const names = new Map(schools.map((s) => [s.id, s.name]));
  return {
    items: items.map((r) => ({ ...r, schoolName: r.schoolId ? (names.get(r.schoolId) ?? null) : null })),
    nextCursor: hasMore ? items[items.length - 1]!.id : null,
  };
});
