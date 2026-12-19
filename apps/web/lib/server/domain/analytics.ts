import "server-only";
import { prisma, Prisma } from "@dalaoqu/database";
import { problemLabels } from "./monitor";

const pct = (a: number, b: number) => (b > 0 ? a / b : null);
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** First compiler error line with file positions, numbers and identifiers in quotes stripped, for grouping. */
export function normalizeCompileError(output: string | null): string | null {
  if (!output) return null;
  const line = output.split("\n").find((l) => /error/i.test(l)) ?? output.split("\n").find((l) => l.trim());
  if (!line) return null;
  return line
    .replace(/^.*?(main\.(cpp|py)|File "[^"]*")[:,]?\s*(line\s*)?\d*:?\d*:?\s*/i, "")
    .replace(/'[^']*'|‘[^’]*’|"[^"]*"/g, "'…'")
    .replace(/\d+/g, "N")
    .trim()
    .slice(0, 160);
}

/** Per-problem difficulty, acceptance, attempts, verdict mix, compile errors, score/time distributions. */
export async function assessmentAnalytics(assessmentId: string) {
  const [aps, subs, results, states] = await Promise.all([
    prisma.assessmentProblem.findMany({
      where: { assessmentId },
      select: { id: true, position: true, points: true, problem: { select: { title: true, topic: true, difficulty: true, variantOf: { select: { label: true } } } } },
    }),
    prisma.submission.findMany({
      where: { assessmentId, attemptRefunded: false, verdict: { not: "PENDING" } },
      select: { assessmentProblemId: true, verdict: true, compileOutput: true, participantId: true },
    }),
    prisma.assessmentResult.findMany({ where: { assessmentId }, select: { totalPoints: true, maxPoints: true, timeSpentSec: true, isPractice: true } }),
    prisma.participantProblemState.findMany({
      where: { assessmentProblem: { assessmentId } },
      select: { assessmentProblemId: true, attemptsUsed: true, solved: true, points: true },
    }),
  ]);
  const labels = problemLabels(aps);
  const verdicts: Record<string, number> = {};
  for (const s of subs) verdicts[s.verdict] = (verdicts[s.verdict] ?? 0) + 1;

  const problems = aps
    .map((ap) => {
      const ss = subs.filter((s) => s.assessmentProblemId === ap.id);
      const st = states.filter((s) => s.assessmentProblemId === ap.id);
      const attempted = st.filter((s) => s.attemptsUsed > 0);
      const solved = st.filter((s) => s.solved);
      return {
        assessmentProblemId: ap.id,
        label: labels.get(ap.id)!,
        title: ap.problem.title,
        topic: ap.problem.topic,
        difficulty: ap.problem.difficulty,
        assigned: st.length,
        attempted: attempted.length,
        solved: solved.length,
        solveRate: pct(solved.length, st.length),
        submissions: ss.length,
        acceptanceRate: pct(ss.filter((s) => s.verdict === "ACCEPTED").length, ss.length),
        averageAttempts: avg(attempted.map((s) => s.attemptsUsed)),
        averageAttemptsToSolve: avg(solved.map((s) => s.attemptsUsed)),
        averagePointsPercent: avg(st.map((s) => (ap.points > 0 ? s.points / ap.points : 0))),
        verdicts: ss.reduce<Record<string, number>>((m, s) => ({ ...m, [s.verdict]: (m[s.verdict] ?? 0) + 1 }), {}),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label));

  const ce = new Map<string, number>();
  for (const s of subs) {
    if (s.verdict !== "COMPILATION_ERROR") continue;
    const k = normalizeCompileError(s.compileOutput);
    if (k) ce.set(k, (ce.get(k) ?? 0) + 1);
  }
  const official = results.filter((r) => !r.isPractice);
  const scoreBuckets = Array.from({ length: 10 }, (_, i) => ({ from: i * 10, to: i * 10 + 10, count: 0 }));
  for (const r of official) {
    const p = r.maxPoints > 0 ? (r.totalPoints / r.maxPoints) * 100 : 0;
    scoreBuckets[Math.min(9, Math.floor(p / 10))]!.count++;
  }
  const maxTime = Math.max(60, ...official.map((r) => r.timeSpentSec));
  const step = Math.ceil(maxTime / 8 / 60) * 60;
  const timeBuckets = Array.from({ length: 8 }, (_, i) => ({ fromSec: i * step, toSec: (i + 1) * step, count: 0 }));
  for (const r of official) timeBuckets[Math.min(7, Math.floor(r.timeSpentSec / step))]!.count++;

  return {
    participants: official.length,
    averagePercent: avg(official.map((r) => (r.maxPoints > 0 ? r.totalPoints / r.maxPoints : 0))),
    averageTimeSec: avg(official.map((r) => r.timeSpentSec)),
    verdicts,
    problems,
    commonCompileErrors: [...ce.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([message, count]) => ({ message, count })),
    scoreDistribution: scoreBuckets,
    timeDistribution: timeBuckets,
  };
}

/** Topic performance over the teacher's official exams. */
export async function topicAnalytics(where: Prisma.ParticipantProblemStateWhereInput) {
  const states = await prisma.participantProblemState.findMany({
    where: { ...where, participant: { room: { assessment: { mode: "EXAM" } } } },
    select: { solved: true, points: true, attemptsUsed: true, assessmentProblem: { select: { points: true, problem: { select: { topic: true } } } } },
  });
  const m = new Map<string, { assigned: number; attempted: number; solved: number; pointsRatio: number[] }>();
  for (const s of states) {
    const topic = s.assessmentProblem.problem.topic || "—";
    const e = m.get(topic) ?? { assigned: 0, attempted: 0, solved: 0, pointsRatio: [] };
    e.assigned++;
    if (s.attemptsUsed > 0) e.attempted++;
    if (s.solved) e.solved++;
    e.pointsRatio.push(s.assessmentProblem.points > 0 ? s.points / s.assessmentProblem.points : 0);
    m.set(topic, e);
  }
  return [...m.entries()]
    .map(([topic, e]) => ({ topic, assigned: e.assigned, attempted: e.attempted, solved: e.solved, solveRate: pct(e.solved, e.assigned), averagePointsPercent: avg(e.pointsRatio) }))
    .sort((a, b) => (a.solveRate ?? 0) - (b.solveRate ?? 0));
}

/** One student's progress in the teacher's assessments (roster student id). */
export async function studentAnalytics(teacherId: string, studentId: string) {
  const participations = await prisma.roomParticipant.findMany({
    where: { studentId, room: { assessment: { teacherId } } },
    orderBy: { joinedAt: "asc" },
    select: {
      id: true,
      joinedAt: true,
      result: { select: { totalPoints: true, maxPoints: true, solvedCount: true, problemCount: true, submissions: true, isPractice: true } },
      room: { select: { code: true, assessment: { select: { id: true, title: true, mode: true } } } },
      submissions: { select: { verdict: true, attemptRefunded: true } },
    },
  });
  const official = participations.filter((p) => p.result && !p.result.isPractice);
  const verdicts: Record<string, number> = {};
  for (const p of participations) for (const s of p.submissions) if (!s.attemptRefunded) verdicts[s.verdict] = (verdicts[s.verdict] ?? 0) + 1;
  const topics = await topicAnalytics({ participant: { studentId, room: { assessment: { teacherId } } } });
  return {
    exams: official.length,
    averagePercent: avg(official.map((p) => (p.result!.maxPoints > 0 ? p.result!.totalPoints / p.result!.maxPoints : 0))),
    solvedProblems: official.reduce((n, p) => n + p.result!.solvedCount, 0),
    verdicts,
    progress: participations.map((p) => ({
      participantId: p.id,
      date: p.joinedAt,
      assessmentId: p.room.assessment.id,
      title: p.room.assessment.title,
      mode: p.room.assessment.mode,
      roomCode: p.room.code,
      totalPoints: p.result?.totalPoints ?? null,
      maxPoints: p.result?.maxPoints ?? null,
      percent: p.result && p.result.maxPoints > 0 ? p.result.totalPoints / p.result.maxPoints : null,
      solved: p.result?.solvedCount ?? null,
      submissions: p.submissions.filter((s) => !s.attemptRefunded).length,
    })),
    strengths: topics.filter((t) => (t.solveRate ?? 0) >= 0.7).reverse(),
    needsImprovement: topics.filter((t) => (t.solveRate ?? 0) < 0.5),
    topics,
  };
}
