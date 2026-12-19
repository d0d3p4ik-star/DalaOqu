import "server-only";
import { prisma, Prisma } from "@dalaoqu/database";
import {
  aggregateVerdict,
  parseScoring,
  pointsForAccepted,
  pointsForPartial,
  type JudgeJobStatus,
  type VerdictCode,
} from "@dalaoqu/shared";

/**
 * Apply a worker execution result to a submission. The web backend — never
 * the worker — decides the verdict (by comparing outputs with the private
 * expected outputs), the awarded points and the attempt bookkeeping.
 * Idempotent: a submission that is no longer PENDING is left untouched.
 */
export async function applySubmissionResult(submissionId: string, status: JudgeJobStatus | null): Promise<void> {
  const sub = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      assessment: { select: { scoring: true, mode: true } },
      assessmentProblem: { select: { points: true } },
      room: { select: { status: true } },
    },
  });
  if (!sub || sub.verdict !== "PENDING") return;

  const tests = await prisma.testCase.findMany({
    where: { problemId: sub.problemId },
    orderBy: { order: "asc" },
    select: { id: true, order: true, isSample: true, expectedOutput: true },
  });

  let verdict: VerdictCode;
  let compileOutput: string | null = null;
  let runtimeError: string | null = null;
  let timeMs: number | null = null;
  let memoryKb: number | null = null;
  let passed = 0;
  let perTest: { testCaseId: string; order: number; isSample: boolean; verdict: VerdictCode; timeMs: number | null; memoryKb: number | null }[] = [];

  if (!status) {
    verdict = "INTERNAL_ERROR";
  } else if (status.compile && !status.compile.ok) {
    verdict = "COMPILATION_ERROR";
    compileOutput = status.compile.output.slice(0, 16_000);
  } else if (!status.tests || tests.length === 0) {
    verdict = "INTERNAL_ERROR";
  } else {
    const agg = aggregateVerdict(tests.map((t) => ({ id: t.id, expectedOutput: t.expectedOutput })), status.tests);
    verdict = agg.verdict;
    passed = agg.passed;
    timeMs = agg.maxTimeMs;
    memoryKb = agg.maxMemoryKb;
    runtimeError = agg.runtimeError;
    if (status.compile?.output) compileOutput = status.compile.output.slice(0, 16_000); // warnings
    const byId = new Map(tests.map((t) => [t.id, t]));
    perTest = agg.tests.map((r) => ({
      testCaseId: r.id,
      order: byId.get(r.id)!.order,
      isSample: byId.get(r.id)!.isSample,
      verdict: r.verdict,
      timeMs: r.timeMs,
      memoryKb: r.memoryKb,
    }));
  }

  const cfg = parseScoring(sub.assessment.scoring);
  const problemPoints = sub.assessmentProblem.points;

  await prisma.$transaction(async (tx) => {
    // serialise with concurrent submits/judgements for this participant+problem
    await tx.$queryRaw`SELECT "id" FROM "ParticipantProblemState"
      WHERE "participantId" = ${sub.participantId} AND "assessmentProblemId" = ${sub.assessmentProblemId} FOR UPDATE`;
    const fresh = await tx.submission.findUniqueOrThrow({ where: { id: sub.id }, select: { verdict: true } });
    if (fresh.verdict !== "PENDING") return;
    const state = await tx.participantProblemState.findUniqueOrThrow({
      where: { participantId_assessmentProblemId: { participantId: sub.participantId, assessmentProblemId: sub.assessmentProblemId } },
    });

    let awarded = 0;
    const stateUpdate: Prisma.ParticipantProblemStateUpdateInput = { lastVerdict: verdict };
    if (state.pendingSubmissionId === sub.id) stateUpdate.pendingSubmissionId = null;

    if (verdict === "INTERNAL_ERROR") {
      // infrastructure failure: the attempt is not counted
      stateUpdate.attemptsUsed = { decrement: 1 };
    } else if (verdict === "ACCEPTED" && !state.solved) {
      awarded = pointsForAccepted(cfg, problemPoints, sub.attemptNumber);
      stateUpdate.solved = true;
      stateUpdate.solvedAt = new Date();
      stateUpdate.points = Math.max(state.points, awarded);
    } else if (cfg.mode === "PARTIAL" && !state.solved && perTest.length > 0) {
      awarded = pointsForPartial(cfg, problemPoints, passed, perTest.length);
      if (awarded > state.points) stateUpdate.points = awarded;
    }

    await tx.submission.update({
      where: { id: sub.id },
      data: {
        verdict,
        points: awarded,
        timeMs,
        memoryKb,
        testsPassed: passed,
        testsTotal: tests.length,
        compileOutput,
        runtimeError,
        judgedAt: new Date(),
        attemptRefunded: verdict === "INTERNAL_ERROR",
      },
    });
    if (perTest.length) {
      await tx.submissionResult.createMany({ data: perTest.map((r) => ({ submissionId: sub.id, ...r })) });
    }
    await tx.participantProblemState.update({ where: { id: state.id }, data: stateUpdate });
    if (sub.room.status === "ENDED") await recomputeParticipantResult(tx, sub.participantId);
  });
}

/** Persist (or refresh) the final result snapshot for one participant. */
export async function recomputeParticipantResult(tx: Prisma.TransactionClient, participantId: string): Promise<void> {
  const p = await tx.roomParticipant.findUniqueOrThrow({
    where: { id: participantId },
    include: {
      room: { include: { timer: true, assessment: { select: { id: true, mode: true } } } },
      states: true,
    },
  });
  const order = (p.problemOrder as string[]) ?? [];
  const aps = await tx.assessmentProblem.findMany({ where: { id: { in: order } }, select: { id: true, points: true } });
  const maxPoints = aps.reduce((n, a) => n + a.points, 0);
  const totalPoints = Math.round(p.states.reduce((n, s) => n + s.points, 0) * 100) / 100;
  const solved = p.states.filter((s) => s.solved).length;
  const submissions = await tx.submission.count({ where: { participantId, attemptRefunded: false } });
  const start = p.room.timer?.startedAt ?? p.joinedAt;
  const effectiveStart = p.joinedAt > start ? p.joinedAt : start;
  const end = p.finishedAt ?? p.room.timer?.endedAt ?? new Date();
  const timeSpentSec = Math.max(0, Math.round((end.getTime() - effectiveStart.getTime()) / 1000));
  const data = {
    assessmentId: p.room.assessment.id,
    roomId: p.roomId,
    totalPoints,
    maxPoints,
    solvedCount: solved,
    problemCount: order.length,
    submissions,
    timeSpentSec,
    completed: true,
    isPractice: p.room.assessment.mode === "PRACTICE",
  };
  await tx.assessmentResult.upsert({ where: { participantId }, create: { participantId, ...data }, update: data });
}
