import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedProblem, validateProblemData } from "@/lib/server/domain/problems";

/** POST /api/v1/problems/:problemId/validate — static checks of statement and test data (no execution). */
export const POST = route<{ problemId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const p = await getOwnedProblem(ctx, params.problemId);
  const result = validateProblemData({ statement: p.statement, tests: p.testCases, referenceSolution: p.private?.referenceSolution });
  return { ...result, reference: p.validationReport ?? null, validatedAt: p.validatedAt };
});
