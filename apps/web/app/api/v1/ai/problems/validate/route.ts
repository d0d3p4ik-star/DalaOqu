import { readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { generatedProblemSchema } from "@/lib/server/ai/gemini";
import { validateProblemData } from "@/lib/server/domain/problems";

/**
 * POST /api/v1/ai/problems/validate — schema + static validation of an (edited) generated
 * problem before saving. Execution of the reference solution happens after saving as a draft
 * (POST /problems/:id/test-reference-solution).
 */
export const POST = route(async ({ req }) => {
  await requireTeacher();
  const raw = await readBody(req, generatedProblemSchema.partial().passthrough(), 4 * 1024 * 1024);
  const strict = generatedProblemSchema.safeParse(raw);
  const schemaIssues = strict.success ? [] : strict.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  const data = validateProblemData({
    statement: raw.statement ?? "",
    tests: [
      ...(raw.examples ?? []).map((t) => ({ input: t.input, expectedOutput: t.output, isSample: true })),
      ...(raw.hiddenTests ?? []).map((t) => ({ input: t.input, expectedOutput: t.output, isSample: false })),
    ],
    referenceSolution: raw.referenceSolution,
  });
  return { ...data, ok: strict.success && data.ok, schemaIssues };
});
