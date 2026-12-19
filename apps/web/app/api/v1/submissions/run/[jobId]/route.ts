import { prisma } from "@dalaoqu/database";
import { judgeJobStatusSchema } from "@dalaoqu/shared";
import { E, route } from "@/lib/server/api";
import { reconcileJobs } from "@/lib/server/judge/jobs";
import { getParticipant } from "@/lib/server/domain/rooms";

/** GET /api/v1/submissions/run/:jobId — result of a custom run (owner only). */
export const GET = route<{ jobId: string }>(async ({ params }) => {
  const p = await getParticipant({ sync: false });
  const owned = await prisma.judgeJob.findFirst({ where: { id: params.jobId, kind: "RUN", ownerParticipantId: p.id }, select: { id: true } });
  if (!owned) throw E.notFound("Run not found");
  await reconcileJobs([owned.id]);
  const job = await prisma.judgeJob.findUniqueOrThrow({ where: { id: owned.id } });
  if (job.status === "QUEUED" || job.status === "DISPATCHED") {
    return { state: job.status === "QUEUED" ? "queued" : "running", workerUnavailable: job.lastError === "JUDGE_UNAVAILABLE" };
  }
  if (job.status === "FAILED" || !job.result) {
    return { state: "failed", error: job.lastError === "JUDGE_UNAVAILABLE" ? "JUDGE_UNAVAILABLE" : "INTERNAL_ERROR" };
  }
  const st = judgeJobStatusSchema.parse(job.result);
  const t = st.tests?.[0];
  return {
    state: "done",
    compile: st.compile ? { ok: st.compile.ok, output: st.compile.output } : null,
    status: t?.status ?? null,
    stdout: t?.stdout ?? "",
    stderr: t?.stderr ?? "",
    exitCode: t?.exitCode ?? null,
    timeMs: t?.timeMs ?? null,
    memoryKb: t?.memoryKb ?? null,
  };
});
