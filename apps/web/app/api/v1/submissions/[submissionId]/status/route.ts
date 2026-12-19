import { route } from "@/lib/server/api";
import { readSubmission } from "@/lib/server/domain/submission-access";

/** GET /api/v1/submissions/:submissionId/status — polling endpoint (advances judging, no source code). */
export const GET = route<{ submissionId: string }>(async ({ params }) => {
  const s = await readSubmission(params.submissionId, { light: true });
  return { id: s.id, verdict: s.verdict, points: s.points, attemptNumber: s.attemptNumber, timeMs: s.timeMs, memoryKb: s.memoryKb, judgedAt: s.judgedAt, compileOutput: s.compileOutput };
});
