import "server-only";
import { prisma } from "@dalaoqu/database";
import { reconcilePendingSubmissions } from "../judge/jobs";
import { isOnline, syncRoom } from "./rooms";

/** Live result table for an assessment (all rooms or one room), computed from server-side state. */
export async function assessmentResults(assessmentId: string, roomId?: string) {
  const rooms = await prisma.room.findMany({ where: { assessmentId, ...(roomId ? { id: roomId } : {}) }, select: { id: true, status: true } });
  await Promise.all(rooms.filter((r) => r.status !== "ENDED").map((r) => syncRoom(r.id)));
  await reconcilePendingSubmissions({ assessmentId, ...(roomId ? { roomId } : {}) });
  const assessment = await prisma.assessment.findUniqueOrThrow({ where: { id: assessmentId }, select: { maxScore: true, mode: true } });
  const participants = await prisma.roomParticipant.findMany({
    where: { roomId: { in: rooms.map((r) => r.id) } },
    orderBy: [{ roomId: "asc" }, { number: "asc" }],
    include: {
      states: { select: { points: true, solved: true, attemptsUsed: true } },
      result: true,
      room: { select: { code: true, status: true, timer: { select: { startedAt: true, endedAt: true } } } },
      student: { select: { id: true, studentCode: true } },
      _count: { select: { submissions: { where: { attemptRefunded: false } } } },
    },
  });
  const now = Date.now();
  const rows = participants.map((p) => {
    const total = Math.round(p.states.reduce((n, s) => n + s.points, 0) * 100) / 100;
    const maxPoints = p.result?.maxPoints ?? assessment.maxScore;
    const start = p.room.timer?.startedAt && p.room.timer.startedAt > p.joinedAt ? p.room.timer.startedAt : p.joinedAt;
    const end = p.finishedAt ?? p.room.timer?.endedAt ?? null;
    return {
      participantId: p.id,
      number: p.number,
      displayName: p.displayName,
      studentId: p.student?.id ?? null,
      studentCode: p.student?.studentCode ?? null,
      roomId: p.roomId,
      roomCode: p.room.code,
      status: p.status,
      online: p.status === "ACTIVE" && isOnline(p.lastSeenAt, now),
      totalPoints: total,
      maxPoints,
      percent: maxPoints > 0 ? total / maxPoints : 0,
      solved: p.states.filter((s) => s.solved).length,
      problemCount: p.states.length,
      submissions: p._count.submissions,
      timeSpentSec: p.result?.timeSpentSec ?? (end ? Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000)) : null),
      completed: p.room.status === "ENDED" || p.status === "FINISHED",
      violationCount: p.violationCount,
      flagged: p.flagged,
    };
  });
  rows.sort((a, b) => b.totalPoints - a.totalPoints || b.solved - a.solved || a.submissions - b.submissions);
  const ranked = rows.map((r, i) => ({ rank: i + 1, ...r }));
  const scores = ranked.map((r) => r.totalPoints);
  const completed = ranked.filter((r) => r.completed);
  return {
    mode: assessment.mode,
    maxScore: assessment.maxScore,
    summary: {
      participants: ranked.length,
      completed: completed.length,
      completionRate: ranked.length ? completed.length / ranked.length : null,
      average: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null,
      highest: scores.length ? Math.max(...scores) : null,
      lowest: scores.length ? Math.min(...scores) : null,
      flagged: ranked.filter((r) => r.flagged).length,
    },
    rows: ranked,
  };
}
