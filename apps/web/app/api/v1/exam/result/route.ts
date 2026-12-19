import { prisma } from "@dalaoqu/database";
import { ApiError, route } from "@/lib/server/api";
import { reconcileJobs } from "@/lib/server/judge/jobs";
import { recomputeParticipantResult } from "@/lib/server/domain/grading";
import { getParticipant } from "@/lib/server/domain/rooms";
import { problemOrderOf } from "@/lib/server/domain/exam";

/**
 * GET /api/v1/exam/result — final result screen. Shows points, solved count,
 * submissions and time. Never includes hidden tests, expected outputs, reference
 * solutions or correct code. If the teacher enabled "Reveal solutions after
 * assessment", only the teacher-written solution notes are added after the room ends.
 */
export const GET = route(async () => {
  const p = await getParticipant();
  const ended = p.room.status === "ENDED";
  if (!ended && p.status !== "FINISHED") throw new ApiError(409, "ROOM_NOT_RUNNING", "Results are available after the examination");

  const pending = await prisma.judgeJob.findMany({
    where: { ownerParticipantId: p.id, kind: "SUBMISSION", status: { in: ["QUEUED", "DISPATCHED"] } },
    select: { id: true },
  });
  if (pending.length) await reconcileJobs(pending.map((j) => j.id));
  let result = await prisma.assessmentResult.findUnique({ where: { participantId: p.id } });
  if (!result || pending.length) {
    await prisma.$transaction((tx) => recomputeParticipantResult(tx, p.id));
    result = await prisma.assessmentResult.findUniqueOrThrow({ where: { participantId: p.id } });
  }
  const stillPending = await prisma.submission.count({ where: { participantId: p.id, verdict: "PENDING" } });

  const order = problemOrderOf(p);
  const [states, aps] = await Promise.all([
    prisma.participantProblemState.findMany({ where: { participantId: p.id } }),
    prisma.assessmentProblem.findMany({
      where: { id: { in: order } },
      select: { id: true, points: true, problem: { select: { title: true, private: p.room.assessment.revealSolutions && ended ? { select: { solutionNotes: true } } : false } } },
    }),
  ]);
  const reveal = p.room.assessment.revealSolutions && ended;
  return {
    assessment: { title: p.room.assessment.title, teacher: p.room.assessment.teacher.fullName, mode: p.room.assessment.mode },
    displayName: p.displayName,
    totalPoints: result.totalPoints,
    maxPoints: result.maxPoints,
    solvedCount: result.solvedCount,
    problemCount: result.problemCount,
    submissions: result.submissions,
    timeSpentSec: result.timeSpentSec,
    completed: ended || p.status === "FINISHED",
    roomEnded: ended,
    pendingSubmissions: stillPending,
    solutionsRevealed: reveal,
    problems: order.map((apId, i) => {
      const s = states.find((x) => x.assessmentProblemId === apId);
      const ap = aps.find((x) => x.id === apId);
      return {
        label: String.fromCharCode(65 + i),
        title: ap?.problem.title ?? "",
        maxPoints: ap?.points ?? 0,
        points: s?.points ?? 0,
        solved: !!s?.solved,
        attempts: s?.attemptsUsed ?? 0,
        ...(reveal ? { solutionNotes: (ap?.problem as { private?: { solutionNotes: string | null } | null })?.private?.solutionNotes ?? null } : {}),
      };
    }),
  };
});
