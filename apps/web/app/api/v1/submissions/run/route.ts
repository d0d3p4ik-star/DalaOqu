import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { LIMITS } from "@dalaoqu/shared";
import { E, readBody, route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { dispatchJob } from "@/lib/server/judge/jobs";
import { getParticipant } from "@/lib/server/domain/rooms";
import { assertAssigned, assertCanWork } from "@/lib/server/domain/exam";

const body = z.object({
  assessmentProblemId: z.string().min(1).max(40),
  language: z.enum(["CPP", "PYTHON"]),
  source: z.string().min(1).max(LIMITS.maxSourceBytes),
  stdin: z.string().max(64 * 1024).default(""),
});

/**
 * POST /api/v1/submissions/run — run code on the student's own input (custom run).
 * Not graded, no attempt is used, hidden tests are never involved.
 */
export const POST = route(async ({ req }) => {
  const p = await getParticipant();
  await rateLimit(`run:${p.id}`, 15, 60);
  const b = await readBody(req, body, LIMITS.maxSourceBytes + 80 * 1024);
  assertAssigned(p, b.assessmentProblemId);
  assertCanWork(p);
  if (b.language !== p.room.assessment.language) throw E.unprocessable("VALIDATION_ERROR", "Language not allowed", [{ path: "language", message: "LANGUAGE_NOT_ALLOWED" }]);
  const active = await prisma.judgeJob.count({ where: { ownerParticipantId: p.id, kind: "RUN", status: { in: ["QUEUED", "DISPATCHED"] } } });
  if (active >= 2) throw E.conflict("SUBMISSION_PENDING", "A previous run is still in progress");
  const ap = await prisma.assessmentProblem.findUniqueOrThrow({
    where: { id: b.assessmentProblemId },
    select: { problemId: true, problem: { select: { timeLimitMs: true, memoryLimitMb: true } } },
  });
  const job = await prisma.judgeJob.create({
    data: {
      kind: "RUN",
      problemId: ap.problemId,
      ownerParticipantId: p.id,
      language: b.language,
      sourceCode: b.source,
      stdin: b.stdin,
      timeLimitMs: ap.problem.timeLimitMs,
      memoryLimitMb: ap.problem.memoryLimitMb,
    },
  });
  await dispatchJob(job.id);
  return { jobId: job.id };
});
