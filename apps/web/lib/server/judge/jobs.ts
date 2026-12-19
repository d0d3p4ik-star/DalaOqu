import "server-only";
import { prisma, Prisma, type JudgeJob } from "@dalaoqu/database";
import { LIMITS, type JudgeJobRequest, type JudgeJobStatus } from "@dalaoqu/shared";
import { getWorkerJob, JudgeUnavailableError, submitToWorker } from "./client";
import { applySubmissionResult } from "../domain/grading";

/**
 * Database-backed job queue. There is no long-running process on the web
 * side (it may run on serverless): jobs are dispatched right after creation
 * and reconciled whenever a client polls for their status. The worker keeps
 * its own in-memory queue; if it restarts and forgets a job, the job is simply
 * dispatched again (job ids are idempotent on the worker).
 */
const MAX_DISPATCH_ATTEMPTS: Record<string, number> = { RUN: 3, SUBMISSION: 8, REFERENCE: 4 };
const JOB_DEADLINE_MS: Record<string, number> = { RUN: 90_000, SUBMISSION: 15 * 60_000, REFERENCE: 5 * 60_000 };
const LEASE_MS = 15_000;

async function buildRequest(job: JudgeJob): Promise<JudgeJobRequest> {
  let tests: { id: string; input: string }[];
  if (job.kind === "RUN") {
    tests = [{ id: "run", input: job.stdin ?? "" }];
  } else {
    const rows = await prisma.testCase.findMany({
      where: { problemId: job.problemId! },
      orderBy: { order: "asc" },
      select: { id: true, input: true },
    });
    tests = rows;
  }
  return {
    jobId: job.id,
    language: job.language,
    source: job.sourceCode,
    tests,
    timeLimitMs: job.timeLimitMs,
    memoryLimitMb: job.memoryLimitMb,
    outputLimitKb: LIMITS.defaultOutputLimitKb,
    stopOnFirstFailure: false,
  };
}

function backoffMs(attempt: number) {
  return Math.min(60_000, 2000 * 2 ** Math.max(0, attempt - 1));
}

/** Try to hand a queued job to the worker. Safe to call concurrently (lease-based claim). */
export async function dispatchJob(jobId: string): Promise<void> {
  const now = new Date();
  const claimed = await prisma.judgeJob.updateMany({
    where: { id: jobId, status: "QUEUED", nextAttemptAt: { lte: now } },
    data: { nextAttemptAt: new Date(now.getTime() + LEASE_MS), dispatchAttempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return;
  const job = await prisma.judgeJob.findUniqueOrThrow({ where: { id: jobId } });
  try {
    await submitToWorker(await buildRequest(job));
    await prisma.judgeJob.updateMany({
      where: { id: jobId, status: "QUEUED" },
      data: { status: "DISPATCHED", workerJobId: job.id, lastError: null },
    });
  } catch (e) {
    const msg = e instanceof JudgeUnavailableError ? "JUDGE_UNAVAILABLE" : `DISPATCH_FAILED: ${(e as Error).message}`;
    if (job.dispatchAttempts >= (MAX_DISPATCH_ATTEMPTS[job.kind] ?? 5) || !(e instanceof JudgeUnavailableError)) {
      await completeJob(job.id, null, msg);
    } else {
      await prisma.judgeJob.update({
        where: { id: jobId },
        data: { lastError: msg, nextAttemptAt: new Date(Date.now() + backoffMs(job.dispatchAttempts)) },
      });
    }
  }
}

/**
 * Mark a job finished exactly once (conditional update) and apply its effects.
 * `status === null` means the job failed without an execution result.
 */
export async function completeJob(jobId: string, status: JudgeJobStatus | null, error?: string): Promise<void> {
  const failed = !status || status.state === "failed" || status.state === "cancelled";
  const meta = await prisma.judgeJob.findUnique({ where: { id: jobId }, select: { kind: true } });
  if (!meta) return;
  // Submissions keep only execution metadata (no program output of hidden tests).
  const stored =
    status && meta.kind === "SUBMISSION"
      ? { ...status, tests: status.tests?.map((t) => ({ ...t, stdout: "", stderr: t.stderr.slice(0, 2000) })) }
      : status;
  const flipped = await prisma.judgeJob.updateMany({
    where: { id: jobId, status: { in: ["QUEUED", "DISPATCHED"] } },
    data: {
      status: failed ? "FAILED" : "COMPLETED",
      result: (stored ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      lastError: failed ? (error ?? status?.error ?? "JOB_FAILED") : null,
      completedAt: new Date(),
    },
  });
  if (flipped.count !== 1) return; // someone else completed it
  const job = await prisma.judgeJob.findUniqueOrThrow({ where: { id: jobId } });
  if (job.kind === "SUBMISSION" && job.submissionId) {
    await applySubmissionResult(job.submissionId, failed ? null : status);
  }
}

async function pollDispatched(job: JudgeJob): Promise<void> {
  try {
    const st = await getWorkerJob(job.id);
    if (!st) {
      // worker restarted and lost the job → re-queue
      await prisma.judgeJob.updateMany({ where: { id: job.id, status: "DISPATCHED" }, data: { status: "QUEUED", nextAttemptAt: new Date() } });
      await dispatchJob(job.id);
      return;
    }
    if (st.state === "done" || st.state === "failed" || st.state === "cancelled") await completeJob(job.id, st);
  } catch (e) {
    if (!(e instanceof JudgeUnavailableError)) console.error("[judge] poll error", e);
  }
}

/** Advance the given jobs (dispatch queued ones, poll dispatched ones, expire stale ones). */
export async function reconcileJobs(jobIds: string[]): Promise<void> {
  if (!jobIds.length) return;
  const jobs = await prisma.judgeJob.findMany({ where: { id: { in: jobIds.slice(0, 50) }, status: { in: ["QUEUED", "DISPATCHED"] } } });
  const now = Date.now();
  await Promise.all(
    jobs.map(async (job) => {
      if (now - job.createdAt.getTime() > (JOB_DEADLINE_MS[job.kind] ?? 600_000)) {
        await completeJob(job.id, null, job.lastError ?? "JOB_TIMEOUT");
        return;
      }
      if (job.status === "QUEUED") await dispatchJob(job.id);
      else await pollDispatched(job);
    }),
  );
}

/** Reconcile pending submission jobs for a room / assessment (used by monitors). */
export async function reconcilePendingSubmissions(where: Prisma.SubmissionWhereInput, limit = 30): Promise<void> {
  const pending = await prisma.submission.findMany({
    where: { ...where, verdict: "PENDING" },
    select: { job: { select: { id: true } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
  await reconcileJobs(pending.map((p) => p.job?.id).filter((x): x is string => !!x));
}
