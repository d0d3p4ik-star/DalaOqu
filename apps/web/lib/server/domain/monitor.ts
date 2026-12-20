import "server-only";
import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { E } from "../api";
import type { TeacherCtx } from "../rbac";
import { reconcilePendingSubmissions } from "../judge/jobs";
import { isOnline, syncRoom, timerView } from "./rooms";

export async function getOwnedRoom(ctx: TeacherCtx, roomId: string) {
  const exists = await prisma.room.findFirst({
    where: { id: roomId, assessment: { teacherId: ctx.user.id, schoolId: ctx.schoolId } },
    select: { id: true },
  });
  if (!exists) throw E.notFound("Room not found");
  await syncRoom(roomId);
  return prisma.room.findUniqueOrThrow({
    where: { id: roomId },
    include: {
      timer: true,
      assessment: {
        select: {
          id: true,
          title: true,
          language: true,
          mode: true,
          durationMinutes: true,
          maxScore: true,
          attemptsPerProblem: true,
          leaderboard: true,
          security: true,
          teacher: { select: { fullName: true } },
          problems: {
            orderBy: [{ position: "asc" }, { id: "asc" }],
            select: { id: true, position: true, points: true, problem: { select: { id: true, title: true, variantOf: { select: { label: true } } } } },
          },
        },
      },
      _count: { select: { participants: true, submissions: true } },
    },
  });
}

export type TeacherRoom = Awaited<ReturnType<typeof getOwnedRoom>>;

/** Letters A, B, C … for problem slots (Codeforces-style identifiers). */
export function problemLabels(aps: { id: string; position: number; problem: { variantOf: { label: string } | null } }[]) {
  const positions = [...new Set(aps.map((a) => a.position))].sort((a, b) => a - b);
  const map = new Map<string, string>();
  for (const ap of aps) {
    const letter = String.fromCharCode(65 + positions.indexOf(ap.position));
    map.set(ap.id, ap.problem.variantOf ? `${letter}${ap.problem.variantOf.label}` : letter);
  }
  return map;
}

export function serializeTeacherRoom(room: TeacherRoom) {
  const labels = problemLabels(room.assessment.problems);
  return {
    id: room.id,
    code: room.code,
    status: room.status,
    scheduledStartAt: room.scheduledStartAt,
    createdAt: room.createdAt,
    finalizedAt: room.finalizedAt,
    timer: timerView(room.timer),
    participantCount: room._count.participants,
    submissionCount: room._count.submissions,
    assessment: {
      id: room.assessment.id,
      title: room.assessment.title,
      language: room.assessment.language,
      mode: room.assessment.mode,
      durationMinutes: room.assessment.durationMinutes,
      maxScore: room.assessment.maxScore,
      attemptsPerProblem: room.assessment.attemptsPerProblem,
      leaderboard: room.assessment.leaderboard,
      teacher: room.assessment.teacher.fullName,
    },
    problems: room.assessment.problems.map((ap) => ({ id: ap.id, label: labels.get(ap.id)!, title: ap.problem.title, points: ap.points })),
  };
}

const LEAVE_TYPES = ["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT"] as const;
const RETURN_TYPES = ["TAB_RETURNED", "WINDOW_RETURNED", "FULLSCREEN_RETURNED"] as const;

/** Live participant table for the teacher monitor. */
export async function participantsOverview(roomId: string) {
  const [participants, subStats, lastMoves] = await Promise.all([
    prisma.roomParticipant.findMany({
      where: { roomId },
      orderBy: { number: "asc" },
      include: {
        states: { select: { assessmentProblemId: true, attemptsUsed: true, solved: true, points: true, lastVerdict: true, pendingSubmissionId: true } },
        student: { select: { id: true, studentCode: true } },
      },
    }),
    prisma.submission.groupBy({
      by: ["participantId", "verdict"],
      where: { roomId, attemptRefunded: false },
      _count: true,
    }),
    // latest leave/return event per participant → "currently away from the exam"
    prisma.violationLog.findMany({
      where: { roomId, type: { in: [...LEAVE_TYPES, ...RETURN_TYPES] } },
      orderBy: { createdAt: "desc" },
      distinct: ["participantId"],
      select: { participantId: true, type: true, createdAt: true },
    }),
  ]);
  const roomLive = (await prisma.room.findUnique({ where: { id: roomId }, select: { status: true } }))?.status !== "ENDED";
  const away = new Map(
    lastMoves
      .filter((m) => (LEAVE_TYPES as readonly string[]).includes(m.type))
      .map((m) => [m.participantId, { type: m.type as string, since: m.createdAt }]),
  );
  const now = Date.now();
  const counts = new Map<string, { total: number; accepted: number; failed: number; pending: number }>();
  for (const s of subStats) {
    const c = counts.get(s.participantId) ?? { total: 0, accepted: 0, failed: 0, pending: 0 };
    c.total += s._count;
    if (s.verdict === "ACCEPTED") c.accepted += s._count;
    else if (s.verdict === "PENDING") c.pending += s._count;
    else c.failed += s._count;
    counts.set(s.participantId, c);
  }
  return participants.map((p) => {
    const order = (p.problemOrder as string[]) ?? [];
    const c = counts.get(p.id) ?? { total: 0, accepted: 0, failed: 0, pending: 0 };
    return {
      id: p.id,
      number: p.number,
      displayName: p.displayName,
      studentId: p.student?.id ?? null,
      studentCode: p.student?.studentCode ?? null,
      status: p.status,
      online: p.status === "ACTIVE" && isOnline(p.lastSeenAt, now),
      lastSeenAt: p.lastSeenAt,
      joinedAt: p.joinedAt,
      finishedAt: p.finishedAt,
      currentProblemId: p.currentProblemId,
      totalPoints: Math.round(p.states.reduce((n, s) => n + s.points, 0) * 100) / 100,
      solved: p.states.filter((s) => s.solved).length,
      problemCount: order.length,
      submissions: c.total,
      accepted: c.accepted,
      failed: c.failed,
      pending: c.pending,
      violationCount: p.violationCount,
      flagged: p.flagged,
      away: p.status === "ACTIVE" && roomLive ? (away.get(p.id) ?? null) : null,
      problems: order.map((apId) => {
        const s = p.states.find((x) => x.assessmentProblemId === apId);
        return { assessmentProblemId: apId, attempts: s?.attemptsUsed ?? 0, solved: !!s?.solved, points: s?.points ?? 0, lastVerdict: s?.lastVerdict ?? null, pending: !!s?.pendingSubmissionId };
      }),
    };
  });
}

export const submissionFilterSchema = z.object({
  roomId: z.string().max(40).optional(),
  participantId: z.string().max(40).optional(),
  assessmentProblemId: z.string().max(40).optional(),
  verdict: z
    .enum(["PENDING", "ACCEPTED", "WRONG_ANSWER", "COMPILATION_ERROR", "RUNTIME_ERROR", "TIME_LIMIT_EXCEEDED", "MEMORY_LIMIT_EXCEEDED", "OUTPUT_LIMIT_EXCEEDED", "INTERNAL_ERROR"])
    .optional(),
  q: z.string().trim().max(80).optional(),
  sort: z.enum(["desc", "asc"]).default("desc"),
  cursor: z.string().max(40).optional(),
  take: z.coerce.number().int().min(1).max(500).default(100),
});
export type SubmissionFilter = z.infer<typeof submissionFilterSchema>;

export function submissionWhere(assessmentId: string, f: Partial<SubmissionFilter>): Prisma.SubmissionWhereInput {
  return {
    assessmentId,
    ...(f.roomId ? { roomId: f.roomId } : {}),
    ...(f.participantId ? { participantId: f.participantId } : {}),
    ...(f.assessmentProblemId ? { assessmentProblemId: f.assessmentProblemId } : {}),
    ...(f.verdict ? { verdict: f.verdict } : {}),
    ...(f.q
      ? {
          OR: [
            { participant: { displayName: { contains: f.q, mode: "insensitive" } } },
            { participant: { student: { studentCode: { contains: f.q, mode: "insensitive" } } } },
            { id: { startsWith: f.q } },
          ],
        }
      : {}),
  };
}

export const submissionListSelect = {
  id: true,
  createdAt: true,
  judgedAt: true,
  language: true,
  verdict: true,
  points: true,
  timeMs: true,
  memoryKb: true,
  attemptNumber: true,
  testsPassed: true,
  testsTotal: true,
  isAuto: true,
  attemptRefunded: true,
  roomId: true,
  assessmentProblemId: true,
  participant: { select: { id: true, number: true, displayName: true, student: { select: { studentCode: true } } } },
  assessmentProblem: { select: { position: true, problem: { select: { title: true } } } },
} satisfies Prisma.SubmissionSelect;

export async function listSubmissions(assessmentId: string, f: SubmissionFilter) {
  await reconcilePendingSubmissions({ assessmentId, ...(f.roomId ? { roomId: f.roomId } : {}) });
  const rows = await prisma.submission.findMany({
    where: submissionWhere(assessmentId, f),
    orderBy: [{ createdAt: f.sort }, { id: f.sort }],
    take: f.take + 1,
    ...(f.cursor ? { cursor: { id: f.cursor }, skip: 1 } : {}),
    select: submissionListSelect,
  });
  const aps = await prisma.assessmentProblem.findMany({
    where: { assessmentId },
    select: { id: true, position: true, problem: { select: { variantOf: { select: { label: true } } } } },
  });
  const labels = problemLabels(aps);
  const items = rows.slice(0, f.take).map((s) => ({
    id: s.id,
    createdAt: s.createdAt,
    judgedAt: s.judgedAt,
    language: s.language,
    verdict: s.verdict,
    points: s.points,
    timeMs: s.timeMs,
    memoryKb: s.memoryKb,
    attemptNumber: s.attemptNumber,
    testsPassed: s.testsPassed,
    testsTotal: s.testsTotal,
    isAuto: s.isAuto,
    attemptRefunded: s.attemptRefunded,
    roomId: s.roomId,
    participantId: s.participant.id,
    participantNumber: s.participant.number,
    studentName: s.participant.displayName,
    studentCode: s.participant.student?.studentCode ?? null,
    assessmentProblemId: s.assessmentProblemId,
    problemLabel: labels.get(s.assessmentProblemId) ?? "?",
    problemTitle: s.assessmentProblem.problem.title,
  }));
  return { items, nextCursor: rows.length > f.take ? rows[f.take - 1]!.id : null };
}

/** Full submission for an authorised teacher: source, compiler output, runtime error, per-test verdicts. */
export async function teacherSubmissionDetail(assessmentId: string, submissionId: string) {
  await reconcilePendingSubmissions({ id: submissionId, assessmentId });
  const s = await prisma.submission.findFirst({
    where: { id: submissionId, assessmentId },
    include: {
      results: { orderBy: { order: "asc" } },
      participant: { select: { id: true, number: true, displayName: true, student: { select: { studentCode: true, fullName: true } } } },
      assessmentProblem: { select: { id: true, position: true, points: true, problem: { select: { id: true, title: true, variantOf: { select: { label: true } } } } } },
      job: { select: { status: true, lastError: true, dispatchAttempts: true } },
    },
  });
  if (!s) throw E.notFound("Submission not found");
  return {
    id: s.id,
    createdAt: s.createdAt,
    judgedAt: s.judgedAt,
    language: s.language,
    verdict: s.verdict,
    points: s.points,
    timeMs: s.timeMs,
    memoryKb: s.memoryKb,
    attemptNumber: s.attemptNumber,
    testsPassed: s.testsPassed,
    testsTotal: s.testsTotal,
    sourceCode: s.sourceCode,
    compileOutput: s.compileOutput,
    runtimeError: s.runtimeError,
    isAuto: s.isAuto,
    attemptRefunded: s.attemptRefunded,
    roomId: s.roomId,
    participant: s.participant,
    problem: { assessmentProblemId: s.assessmentProblem.id, position: s.assessmentProblem.position, points: s.assessmentProblem.points, ...s.assessmentProblem.problem },
    tests: s.results.map((r) => ({ order: r.order, isSample: r.isSample, verdict: r.verdict, timeMs: r.timeMs, memoryKb: r.memoryKb })),
    judge: s.job,
  };
}
