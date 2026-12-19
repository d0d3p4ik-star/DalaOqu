import "server-only";
import { prisma } from "@dalaoqu/database";
import { E } from "../api";
import { reconcileJobs } from "../judge/jobs";
import { getSessionUser } from "../session";
import { teacherSubmissionDetail } from "./monitor";
import { tryGetParticipant } from "./rooms";
import { serializeStudentSubmission } from "./submissions";

/**
 * Read a submission as whoever is asking: the participant who made it gets the
 * restricted student view; the assessment's teacher gets the full detail.
 * Anyone else receives 404 (no existence oracle).
 */
export async function readSubmission(submissionId: string, opts: { light?: boolean } = {}) {
  const sub = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: { id: true, participantId: true, assessmentId: true, assessment: { select: { teacherId: true } }, job: { select: { id: true, status: true } } },
  });
  if (!sub) throw E.notFound("Submission not found");
  const participant = await tryGetParticipant();
  if (participant?.id === sub.participantId) {
    if (sub.job && (sub.job.status === "QUEUED" || sub.job.status === "DISPATCHED")) await reconcileJobs([sub.job.id]);
    const fresh = await prisma.submission.findUniqueOrThrow({ where: { id: sub.id } });
    return { view: "student" as const, ...serializeStudentSubmission(fresh) };
  }
  const user = await getSessionUser();
  if (user?.role === "TEACHER" && user.status === "ACTIVE" && sub.assessment.teacherId === user.id) {
    const d = await teacherSubmissionDetail(sub.assessmentId, sub.id);
    if (opts.light) {
      const { sourceCode: _s, ...rest } = d;
      return { view: "teacher" as const, ...rest };
    }
    return { view: "teacher" as const, ...d };
  }
  throw E.notFound("Submission not found");
}
