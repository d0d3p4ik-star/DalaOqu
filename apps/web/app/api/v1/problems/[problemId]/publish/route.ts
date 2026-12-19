import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedProblem, serializeOwnerProblem } from "@/lib/server/domain/problems";
import { publishProblem } from "@/lib/server/domain/problem-service";

/** POST /api/v1/problems/:problemId/publish — teacher approval; required before use in a published assessment. */
export const POST = route<{ problemId: string }>(async ({ params }) => {
  const ctx = await requireTeacher({ write: true });
  const p = await getOwnedProblem(ctx, params.problemId);
  const { problem, warnings } = await publishProblem(ctx, p);
  return { problem: serializeOwnerProblem(problem), warnings };
});
