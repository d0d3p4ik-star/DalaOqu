import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { created, readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getReadableProblem, serializeOwnerProblem } from "@/lib/server/domain/problems";
import { createProblem, problemToInput } from "@/lib/server/domain/problem-service";

const body = z.object({
  /** Create an equivalent variant of the problem (linked to the original) instead of an independent copy. */
  asVariant: z.boolean().default(false),
  label: z.string().trim().min(1).max(20).optional(),
});

/**
 * POST /api/v1/problems/:problemId/duplicate — copy a problem into the teacher's library.
 * Copies of a colleague's problem contain only public data and samples (no hidden tests or reference).
 */
export const POST = route<{ problemId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher({ write: true });
  const opts = await readBody(req, body);
  const { problem, isOwner } = await getReadableProblem(ctx, params.problemId);
  const input = problemToInput(problem, isOwner);
  const copy = await prisma.$transaction(async (tx) => {
    if (opts.asVariant && isOwner) {
      const count = await tx.problemVariant.count({ where: { baseProblemId: problem.id } });
      const label = opts.label ?? String.fromCharCode(66 + count); // B, C, D …
      const p = await createProblem(ctx, { ...input, title: `${problem.title} (${label})` }, tx);
      await tx.problemVariant.create({ data: { baseProblemId: problem.id, variantProblemId: p.id, label } });
      return p;
    }
    return createProblem(ctx, { ...input, title: `${problem.title} (copy)`.slice(0, 160) }, tx);
  });
  return created(serializeOwnerProblem(copy));
});
