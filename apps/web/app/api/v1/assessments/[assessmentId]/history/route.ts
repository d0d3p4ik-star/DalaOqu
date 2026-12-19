import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";

/** GET /api/v1/assessments/:assessmentId/history — change and examination history. */
export const GET = route<{ assessmentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const rooms = await prisma.room.findMany({ where: { assessmentId: a.id }, select: { id: true } });
  const items = await prisma.activityLog.findMany({
    where: {
      OR: [
        { entityType: "assessment", entityId: a.id },
        { entityType: "room", entityId: { in: rooms.map((r) => r.id) } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, type: true, metadata: true, createdAt: true, entityType: true, entityId: true },
  });
  return items;
});
