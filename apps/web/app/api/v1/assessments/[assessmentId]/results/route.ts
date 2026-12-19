import { z } from "zod";
import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { assessmentResults } from "@/lib/server/domain/results";

/** GET /api/v1/assessments/:assessmentId/results — ranking and summary (optionally for one room). */
export const GET = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const q = readQuery(req, z.object({ roomId: z.string().max(40).optional() }));
  return { assessment: { id: a.id, title: a.title }, ...(await assessmentResults(a.id, q.roomId)) };
});
