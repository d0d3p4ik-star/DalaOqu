import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { getParticipant } from "@/lib/server/domain/rooms";
import { problemOrderOf } from "@/lib/server/domain/exam";
import { serializeStudentSubmission } from "@/lib/server/domain/submissions";

/**
 * GET /api/v1/problems/:problemId/submissions/me — the participant's own submissions
 * for one problem. `problemId` may be the problem id or the assessment-problem id.
 */
export const GET = route<{ problemId: string }>(async ({ params }) => {
  const p = await getParticipant({ sync: false });
  const order = problemOrderOf(p);
  const rows = await prisma.submission.findMany({
    where: {
      participantId: p.id,
      assessmentProblemId: { in: order },
      OR: [{ problemId: params.problemId }, { assessmentProblemId: params.problemId }],
    },
    orderBy: { createdAt: "desc" },
  });
  return rows.map(serializeStudentSubmission);
});
