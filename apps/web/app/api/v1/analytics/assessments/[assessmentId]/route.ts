import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { assessmentAnalytics } from "@/lib/server/domain/analytics";
import { assessmentResults } from "@/lib/server/domain/results";

/** GET /api/v1/analytics/assessments/:assessmentId */
export const GET = route<{ assessmentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const [analytics, results] = await Promise.all([assessmentAnalytics(a.id), assessmentResults(a.id)]);
  return { assessment: { id: a.id, title: a.title, mode: a.mode }, ...analytics, ranking: results.rows.slice(0, 50), summary: results.summary };
});
