import { z } from "zod";
import { readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { rateLimit } from "@/lib/server/rate-limit";
import { getOwnedProblem } from "@/lib/server/domain/problems";
import { referenceRunStatus, startReferenceRun } from "@/lib/server/domain/problem-service";

type P = { problemId: string };

/** POST — run the reference solution against every test case on the Judge Worker. Returns a job id to poll. */
export const POST = route<P>(async ({ params }) => {
  const ctx = await requireTeacher();
  await rateLimit(`ref-run:${ctx.user.id}`, 30, 600);
  const p = await getOwnedProblem(ctx, params.problemId);
  return startReferenceRun(ctx, p);
});

/** GET ?jobId= — job state; when finished, per-test comparison (teacher-only data). */
export const GET = route<P>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const { jobId } = readQuery(req, z.object({ jobId: z.string().min(1).max(64) }));
  await getOwnedProblem(ctx, params.problemId);
  return referenceRunStatus(ctx, params.problemId, jobId);
});
