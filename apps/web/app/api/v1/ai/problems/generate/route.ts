// Gemini calls (with one retry) can take up to ~4 minutes.
export const maxDuration = 300;

import { readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { rateLimit } from "@/lib/server/rate-limit";
import { generateParamsSchema, generateProblems } from "@/lib/server/ai/gemini";
import { validateProblemData } from "@/lib/server/domain/problems";

/**
 * POST /api/v1/ai/problems/generate — generate draft problems with Gemini. Nothing is
 * saved: the teacher reviews/edits, saves as a draft, tests the reference solution and publishes.
 */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  await rateLimit(`ai:${ctx.user.id}`, 5, 60);
  const params = await readBody(req, generateParamsSchema);
  const problems = await generateProblems({ id: ctx.user.id, schoolId: ctx.schoolId }, params);
  return {
    problems: problems.map((p) => ({
      ...p,
      language: params.language,
      topic: params.topic,
      educationLevel: params.educationLevel,
      validation: validateProblemData({
        statement: p.statement,
        tests: [
          ...p.examples.map((t) => ({ input: t.input, expectedOutput: t.output, isSample: true })),
          ...p.hiddenTests.map((t) => ({ input: t.input, expectedOutput: t.output, isSample: false })),
        ],
        referenceSolution: p.referenceSolution,
      }),
    })),
  };
});
