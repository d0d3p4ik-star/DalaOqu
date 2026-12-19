import { prisma } from "@dalaoqu/database";
import { E, noContent, readBody, route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { requireTeacher } from "@/lib/server/rbac";
import {
  assertProblemNotInLiveRoom,
  getOwnedProblem,
  getReadableProblem,
  PROBLEM_BODY_LIMIT,
  problemInputSchema,
  serializeColleagueProblem,
  serializeOwnerProblem,
} from "@/lib/server/domain/problems";
import { updateProblem } from "@/lib/server/domain/problem-service";
import { patchSchema } from "@/lib/server/patch";

type P = { problemId: string };

async function variantsOf(problemId: string) {
  const rows = await prisma.problemVariant.findMany({
    where: { baseProblemId: problemId, variantProblem: { deletedAt: null } },
    select: { label: true, variantProblem: { select: { id: true, title: true, status: true } } },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((r) => ({ label: r.label, ...r.variantProblem }));
}

/** GET /api/v1/problems/:problemId — full data for the author; statement + samples for colleagues. */
export const GET = route<P>(async ({ params }) => {
  const ctx = await requireTeacher();
  const { problem, isOwner } = await getReadableProblem(ctx, params.problemId);
  const base = await prisma.problemVariant.findUnique({ where: { variantProblemId: problem.id }, select: { baseProblemId: true, label: true } });
  return {
    ...(isOwner ? serializeOwnerProblem(problem) : serializeColleagueProblem(problem)),
    variants: await variantsOf(problem.id),
    variantOf: base,
  };
});

/** PATCH /api/v1/problems/:problemId — author only; locked while used in a running examination. */
export const PATCH = route<P>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const existing = await getOwnedProblem(ctx, params.problemId);
  const input = await readBody(req, patchSchema(problemInputSchema), PROBLEM_BODY_LIMIT);
  await assertProblemNotInLiveRoom(existing.id);
  const p = await updateProblem(ctx, existing.id, input);
  return serializeOwnerProblem(p);
});

/** DELETE /api/v1/problems/:problemId — soft delete; problems used in assessments stay referenced. */
export const DELETE = route<P>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const p = await getOwnedProblem(ctx, params.problemId);
  await assertProblemNotInLiveRoom(p.id);
  const inUse = await prisma.assessmentProblem.count({ where: { problemId: p.id, assessment: { deletedAt: null, status: { not: "ARCHIVED" } } } });
  if (inUse > 0) throw E.conflict("CONFLICT", "Problem is used in assessments");
  await prisma.problem.update({ where: { id: p.id }, data: { deletedAt: new Date(), status: "ARCHIVED" } });
  await logActivity({ schoolId: ctx.schoolId, userId: ctx.user.id, type: "problem.deleted", entityType: "problem", entityId: p.id, metadata: { title: p.title } });
  return noContent();
});
