import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { codeSimilarity } from "@dalaoqu/shared";
import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { problemLabels } from "@/lib/server/domain/monitor";

/**
 * GET /api/v1/assessments/:assessmentId/similarity — pairs of similar final solutions per problem,
 * for teacher review only. Similarity is an indicator, not evidence: short or standard
 * solutions are naturally alike.
 */
export const GET = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const q = readQuery(req, z.object({ roomId: z.string().max(40).optional(), threshold: z.coerce.number().min(0.3).max(1).default(0.7) }));
  const subs = await prisma.submission.findMany({
    where: { assessmentId: a.id, ...(q.roomId ? { roomId: q.roomId } : {}), verdict: { notIn: ["PENDING", "COMPILATION_ERROR", "INTERNAL_ERROR"] } },
    orderBy: { createdAt: "desc" },
    select: { id: true, participantId: true, assessmentProblemId: true, sourceCode: true, verdict: true, participant: { select: { displayName: true } } },
    take: 4000,
  });
  // latest judged submission per participant and problem
  const latest = new Map<string, (typeof subs)[number]>();
  for (const s of subs) {
    const k = `${s.assessmentProblemId}:${s.participantId}`;
    if (!latest.has(k)) latest.set(k, s);
  }
  const byProblem = new Map<string, (typeof subs)[number][]>();
  for (const s of latest.values()) byProblem.set(s.assessmentProblemId, [...(byProblem.get(s.assessmentProblemId) ?? []), s]);
  const aps = await prisma.assessmentProblem.findMany({
    where: { assessmentId: a.id },
    select: { id: true, position: true, problem: { select: { title: true, variantOf: { select: { label: true } } } } },
  });
  const labels = problemLabels(aps);
  const pairs: { problemLabel: string; problemTitle: string; similarity: number; a: { submissionId: string; name: string; verdict: string }; b: { submissionId: string; name: string; verdict: string } }[] = [];
  for (const [apId, list] of byProblem) {
    const limited = list.slice(0, 150); // O(n²) bound
    for (let i = 0; i < limited.length; i++) {
      for (let j = i + 1; j < limited.length; j++) {
        const x = limited[i]!;
        const y = limited[j]!;
        const sim = codeSimilarity(x.sourceCode, y.sourceCode);
        if (sim >= q.threshold) {
          pairs.push({
            problemLabel: labels.get(apId) ?? "?",
            problemTitle: aps.find((p) => p.id === apId)?.problem.title ?? "",
            similarity: Math.round(sim * 1000) / 1000,
            a: { submissionId: x.id, name: x.participant.displayName, verdict: x.verdict },
            b: { submissionId: y.id, name: y.participant.displayName, verdict: y.verdict },
          });
        }
      }
    }
  }
  pairs.sort((p, r) => r.similarity - p.similarity);
  return { threshold: q.threshold, pairs: pairs.slice(0, 200) };
});
