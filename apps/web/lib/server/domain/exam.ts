import "server-only";
import { prisma } from "@dalaoqu/database";
import { ApiError } from "../api";
import { reconcileJobs } from "../judge/jobs";
import { parseSecurity } from "./assessments";
import { studentProblemSelect, serializeStudentProblem } from "./problems";
import { timerView, type ParticipantCtx } from "./rooms";

export function problemOrderOf(p: { problemOrder: unknown }): string[] {
  return Array.isArray(p.problemOrder) ? (p.problemOrder as string[]) : [];
}

/** Room must be running and the participant active to change anything (submit, run, drafts). */
export function assertCanWork(p: ParticipantCtx) {
  if (p.room.status === "ENDED") throw new ApiError(409, "ROOM_CLOSED", "The examination has ended");
  if (p.room.status !== "RUNNING") throw new ApiError(409, "ROOM_NOT_RUNNING", "The examination is not running");
  if (p.status === "FINISHED") throw new ApiError(409, "ROOM_CLOSED", "You have finished this examination");
  if (p.status === "LEFT") throw new ApiError(409, "ROOM_CLOSED", "You have left this examination");
}

export function assertAssigned(p: ParticipantCtx, assessmentProblemId: string) {
  if (!problemOrderOf(p).includes(assessmentProblemId)) throw new ApiError(404, "NOT_FOUND", "Problem not assigned");
}

/** Light state polled every 2–3 s by the exam page (no statements). */
export async function examState(p: ParticipantCtx) {
  const order = problemOrderOf(p);
  const [states, pendingJobs] = await Promise.all([
    prisma.participantProblemState.findMany({
      where: { participantId: p.id },
      select: { assessmentProblemId: true, attemptsUsed: true, solved: true, points: true, lastVerdict: true, pendingSubmissionId: true },
    }),
    prisma.judgeJob.findMany({
      where: { ownerParticipantId: p.id, kind: "SUBMISSION", status: { in: ["QUEUED", "DISPATCHED"] } },
      select: { id: true },
    }),
  ]);
  if (pendingJobs.length) await reconcileJobs(pendingJobs.map((j) => j.id));
  const fresh = pendingJobs.length
    ? await prisma.participantProblemState.findMany({
        where: { participantId: p.id },
        select: { assessmentProblemId: true, attemptsUsed: true, solved: true, points: true, lastVerdict: true, pendingSubmissionId: true },
      })
    : states;
  const a = p.room.assessment;
  const limit = a.attemptsPerProblem;
  const showProblems = p.room.status !== "WAITING";
  return {
    room: { id: p.room.id, code: p.room.code, status: p.room.status, scheduledStartAt: p.room.scheduledStartAt },
    timer: timerView(p.room.timer),
    assessment: {
      id: a.id,
      title: a.title,
      description: a.description,
      teacher: a.teacher.fullName,
      language: a.language,
      durationMinutes: a.durationMinutes,
      attemptsPerProblem: limit,
      maxScore: a.maxScore,
      mode: a.mode,
      leaderboard: a.leaderboard,
      security: parseSecurity(a.security),
      problemCount: order.length,
    },
    participant: {
      id: p.id,
      number: p.number,
      displayName: p.displayName,
      status: p.status,
      violationCount: p.violationCount,
      currentProblemId: p.currentProblemId,
    },
    problems: showProblems
      ? order.map((apId, i) => {
          const s = fresh.find((x) => x.assessmentProblemId === apId);
          const used = s?.attemptsUsed ?? 0;
          return {
            assessmentProblemId: apId,
            label: String.fromCharCode(65 + i),
            attemptsUsed: used,
            attemptsLeft: limit === null ? null : Math.max(0, limit - used),
            solved: !!s?.solved,
            points: s?.points ?? 0,
            lastVerdict: s?.lastVerdict ?? null,
            pending: !!s?.pendingSubmissionId,
          };
        })
      : [],
    totalPoints: Math.round(fresh.reduce((n, s) => n + s.points, 0) * 100) / 100,
  };
}

/** Statements for the participant's assigned problems — public fields and sample tests only. */
export async function examProblems(p: ParticipantCtx) {
  const order = problemOrderOf(p);
  const aps = await prisma.assessmentProblem.findMany({
    where: { id: { in: order } },
    select: { id: true, points: true, problem: { select: studentProblemSelect } },
  });
  const drafts = await prisma.codeDraft.findMany({ where: { participantId: p.id }, select: { assessmentProblemId: true, code: true, updatedAt: true } });
  return order.map((apId, i) => {
    const ap = aps.find((x) => x.id === apId)!;
    return {
      assessmentProblemId: apId,
      label: String.fromCharCode(65 + i),
      points: ap.points,
      ...serializeStudentProblem(ap.problem, p.room.assessment.language),
      draft: drafts.find((d) => d.assessmentProblemId === apId) ?? null,
    };
  });
}

export function leaderboardVisible(p: ParticipantCtx) {
  const lb = p.room.assessment.leaderboard;
  if (lb === "HIDDEN") return false;
  if (lb === "DURING") return true;
  return p.room.status === "ENDED"; // AFTER
}
