import "server-only";
import { prisma, type Language, type Submission } from "@dalaoqu/database";
import { E } from "../api";
import { dispatchJob } from "../judge/jobs";

interface CreateInput {
  participantId: string;
  assessmentProblemId: string;
  language: Language;
  source: string;
  idempotencyKey?: string | null;
}

/**
 * Create a graded submission. Attempt accounting is done here, server-side,
 * inside a transaction holding a row lock on the participant's problem state:
 *  - concurrent requests for the same problem are serialised;
 *  - a retried request with the same idempotency key returns the original submission;
 *  - solved problems, exhausted limits and in-flight submissions are rejected.
 * The caller is responsible for checking that the room accepts submissions.
 */
export async function createSubmission(input: CreateInput, opts: { isAuto?: boolean } = {}): Promise<{ submission: Submission; duplicate: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; attemptsUsed: number; solved: boolean; pendingSubmissionId: string | null }[]>`
      SELECT "id", "attemptsUsed", "solved", "pendingSubmissionId" FROM "ParticipantProblemState"
      WHERE "participantId" = ${input.participantId} AND "assessmentProblemId" = ${input.assessmentProblemId}
      FOR UPDATE`;
    const state = locked[0];
    if (!state) throw E.notFound("Problem not assigned");

    if (input.idempotencyKey) {
      const existing = await tx.submission.findUnique({
        where: { participantId_idempotencyKey: { participantId: input.participantId, idempotencyKey: input.idempotencyKey } },
      });
      if (existing) {
        if (existing.assessmentProblemId !== input.assessmentProblemId) throw E.conflict("CONFLICT", "Idempotency key reused");
        return { submission: existing, duplicate: true, jobId: null as string | null };
      }
    }
    if (state.solved) throw E.conflict("ALREADY_SOLVED", "Problem already accepted");
    if (state.pendingSubmissionId) throw E.conflict("SUBMISSION_PENDING", "Previous submission is still being judged");

    const ap = await tx.assessmentProblem.findUniqueOrThrow({
      where: { id: input.assessmentProblemId },
      select: {
        problemId: true,
        assessmentId: true,
        assessment: { select: { attemptsPerProblem: true, language: true } },
        problem: { select: { timeLimitMs: true, memoryLimitMb: true } },
      },
    });
    if (input.language !== ap.assessment.language) throw E.unprocessable("VALIDATION_ERROR", "Language not allowed", [{ path: "language", message: "LANGUAGE_NOT_ALLOWED" }]);
    const limit = ap.assessment.attemptsPerProblem;
    if (limit !== null && state.attemptsUsed >= limit) throw E.conflict("ATTEMPT_LIMIT_REACHED", "No attempts left for this problem");

    const participant = await tx.roomParticipant.findUniqueOrThrow({ where: { id: input.participantId }, select: { roomId: true } });
    const submission = await tx.submission.create({
      data: {
        roomId: participant.roomId,
        assessmentId: ap.assessmentId,
        participantId: input.participantId,
        assessmentProblemId: input.assessmentProblemId,
        problemId: ap.problemId,
        language: input.language,
        sourceCode: input.source,
        attemptNumber: state.attemptsUsed + 1,
        idempotencyKey: input.idempotencyKey ?? null,
        isAuto: !!opts.isAuto,
      },
    });
    const job = await tx.judgeJob.create({
      data: {
        kind: "SUBMISSION",
        submissionId: submission.id,
        problemId: ap.problemId,
        ownerParticipantId: input.participantId,
        language: input.language,
        sourceCode: input.source,
        timeLimitMs: ap.problem.timeLimitMs,
        memoryLimitMb: ap.problem.memoryLimitMb,
      },
    });
    await tx.participantProblemState.update({
      where: { id: state.id },
      data: { attemptsUsed: { increment: 1 }, pendingSubmissionId: submission.id, lastVerdict: "PENDING" },
    });
    return { submission, duplicate: false, jobId: job.id as string | null };
  });
  if (result.jobId) await dispatchJob(result.jobId);
  return { submission: result.submission, duplicate: result.duplicate };
}

/**
 * What a student may see about their own submission: verdict, points, attempt,
 * resource usage and their own compiler output. No test data, no program
 * output on hidden tests, no stderr (which could echo hidden inputs).
 */
export function serializeStudentSubmission(s: Submission) {
  return {
    id: s.id,
    assessmentProblemId: s.assessmentProblemId,
    attemptNumber: s.attemptNumber,
    verdict: s.verdict,
    points: s.points,
    timeMs: s.timeMs,
    memoryKb: s.memoryKb,
    compileOutput: s.verdict === "COMPILATION_ERROR" ? s.compileOutput : null,
    isAuto: s.isAuto,
    attemptRefunded: s.attemptRefunded,
    createdAt: s.createdAt,
    judgedAt: s.judgedAt,
  };
}
