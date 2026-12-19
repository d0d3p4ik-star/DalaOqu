import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import { assessmentInclude, getOwnedAssessment, publishIssues, serializeAssessment } from "@/lib/server/domain/assessments";

/** POST /api/v1/assessments/:assessmentId/publish — requires published problems with hidden tests. */
export const POST = route<{ assessmentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const a = await getOwnedAssessment(ctx, params.assessmentId);
  const issues = publishIssues(a);
  if (issues.length) throw E.unprocessable("ASSESSMENT_NOT_READY", "Assessment is not ready to publish", issues);
  const u = await prisma.assessment.update({
    where: { id: a.id },
    data: { status: "PUBLISHED", publishedAt: a.publishedAt ?? new Date() },
    include: assessmentInclude,
  });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "assessment.published", entityType: "assessment", entityId: a.id, metadata: { title: a.title } });
  return serializeAssessment(u, ctx.user.id);
});
