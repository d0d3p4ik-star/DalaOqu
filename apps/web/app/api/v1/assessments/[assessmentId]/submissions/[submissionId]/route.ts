import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { teacherSubmissionDetail } from "@/lib/server/domain/monitor";

/** GET /api/v1/assessments/:assessmentId/submissions/:submissionId — source code, compiler output, per-test verdicts. */
export const GET = route<{ assessmentId: string; submissionId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  return teacherSubmissionDetail(a.id, params.submissionId);
});
