import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { listSubmissions, submissionFilterSchema } from "@/lib/server/domain/monitor";

/** GET /api/v1/assessments/:assessmentId/submissions — Codeforces-style submission monitor (filters, cursor). */
export const GET = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  return listSubmissions(a.id, readQuery(req, submissionFilterSchema));
});
