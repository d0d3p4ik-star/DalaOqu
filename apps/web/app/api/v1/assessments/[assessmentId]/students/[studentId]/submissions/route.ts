import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { listSubmissions } from "@/lib/server/domain/monitor";

/**
 * GET /api/v1/assessments/:assessmentId/students/:studentId/submissions — submission history of
 * one student. `studentId` is a participant id or a roster student id.
 */
export const GET = route<{ assessmentId: string; studentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const participants = await prisma.roomParticipant.findMany({
    where: { room: { assessmentId: a.id }, OR: [{ id: params.studentId }, { studentId: params.studentId }] },
    select: { id: true },
  });
  if (!participants.length) throw E.notFound("Student not found in this assessment");
  const items = [];
  for (const p of participants) {
    items.push(...(await listSubmissions(a.id, { participantId: p.id, sort: "desc", take: 500 })).items);
  }
  return items;
});
