import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";

/** GET /api/v1/teacher/activity — the teacher's own activity feed. */
export const GET = route(async ({ req }) => {
  const ctx = await requireTeacher();
  const q = readQuery(req, z.object({ take: z.coerce.number().int().min(1).max(200).default(50), cursor: z.string().max(40).optional() }));
  const rows = await prisma.activityLog.findMany({
    where: { userId: ctx.user.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: q.take + 1,
    ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
    select: { id: true, type: true, entityType: true, entityId: true, metadata: true, createdAt: true },
  });
  return { items: rows.slice(0, q.take), nextCursor: rows.length > q.take ? rows[q.take - 1]!.id : null };
});
