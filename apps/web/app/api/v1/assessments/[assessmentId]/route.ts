import { prisma } from "@dalaoqu/database";
import { E, noContent, readBody, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import {
  assertNoLiveRoom,
  assertProblemsEditable,
  assessmentInclude,
  assessmentPatchSchema,
  checkReferences,
  getOwnedAssessment,
  publishIssues,
  serializeAssessment,
} from "@/lib/server/domain/assessments";

type P = { assessmentId: string };

/** GET /api/v1/assessments/:assessmentId */
export const GET = route<P>(async ({ params }) => {
  const ctx = await requireTeacher();
  const a = await getOwnedAssessment(ctx, params.assessmentId);
  return { ...serializeAssessment(a, ctx.user.id), publishIssues: publishIssues(a) };
});

/** PATCH /api/v1/assessments/:assessmentId — the problem list is locked once students joined. */
export const PATCH = route<P>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const a = await getOwnedAssessment(ctx, params.assessmentId);
  const input = await readBody(req, assessmentPatchSchema, 512 * 1024);
  await assertNoLiveRoom(a.id);
  if (input.problems) await assertProblemsEditable(a.id);
  const language = input.language ?? a.language;
  if (input.language && input.language !== a.language) await assertProblemsEditable(a.id);
  const problems = input.problems ?? a.problems.map((p) => ({ problemId: p.problemId, position: p.position, points: p.points }));
  const maxScore = await checkReferences(ctx, { language, problems, classId: input.classId, useVariants: input.useVariants ?? a.useVariants });
  const from = input.availableFrom !== undefined ? input.availableFrom : a.availableFrom;
  const until = input.availableUntil !== undefined ? input.availableUntil : a.availableUntil;
  if (from && until && from >= until) {
    throw E.unprocessable("VALIDATION_ERROR", "Invalid range", [{ path: "availableUntil", message: "INVALID_RANGE" }]);
  }
  const { problems: newProblems, ...data } = input;
  const updated = await prisma.$transaction(async (tx) => {
    if (newProblems) {
      await tx.assessmentProblem.deleteMany({ where: { assessmentId: a.id } });
      await tx.assessmentProblem.createMany({ data: newProblems.map((p) => ({ ...p, assessmentId: a.id })) });
    }
    const u = await tx.assessment.update({ where: { id: a.id }, data: { ...data, maxScore }, include: assessmentInclude });
    await logActivity(
      { schoolId: ctx.schoolId, userId: ctx.user.id, type: "assessment.updated", entityType: "assessment", entityId: a.id, metadata: { fields: Object.keys(input) } },
      tx,
    );
    return u;
  });
  return { ...serializeAssessment(updated, ctx.user.id), publishIssues: publishIssues(updated) };
});

/** DELETE /api/v1/assessments/:assessmentId — hard delete for unused drafts, otherwise soft delete (history preserved). */
export const DELETE = route<P>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const a = await getOwnedAssessment(ctx, params.assessmentId);
  await assertNoLiveRoom(a.id);
  if (a.rooms.length === 0) {
    await prisma.assessment.delete({ where: { id: a.id } });
  } else {
    await prisma.assessment.update({ where: { id: a.id }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
  }
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "assessment.deleted", entityType: "assessment", entityId: a.id, metadata: { title: a.title } });
  return noContent();
});
