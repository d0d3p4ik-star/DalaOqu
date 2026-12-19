import { toCsv, VERDICT_SHORT, type VerdictCode } from "@dalaoqu/shared";
import { csvResponse, readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { listSubmissions, submissionFilterSchema } from "@/lib/server/domain/monitor";

/** GET /api/v1/assessments/:assessmentId/submissions/export — submission log as CSV (same filters as the monitor). */
export const GET = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const f = readQuery(req, submissionFilterSchema);
  const all: Awaited<ReturnType<typeof listSubmissions>>["items"] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 40; page++) {
    const r = await listSubmissions(a.id, { ...f, take: 500, cursor });
    all.push(...r.items);
    if (!r.nextCursor) break;
    cursor = r.nextCursor;
  }
  const csv = toCsv(
    ["submission_id", "time", "participant", "student_code", "problem", "language", "verdict", "attempt", "points", "time_ms", "memory_kb", "tests_passed", "tests_total", "auto"],
    all.map((s) => [
      s.id,
      s.createdAt,
      s.studentName,
      s.studentCode ?? "",
      s.problemLabel,
      s.language === "CPP" ? "C++" : "Python",
      VERDICT_SHORT[s.verdict as VerdictCode],
      s.attemptNumber,
      s.points,
      s.timeMs ?? "",
      s.memoryKb ?? "",
      s.testsPassed,
      s.testsTotal,
      s.isAuto ? "yes" : "no",
    ]),
  );
  return csvResponse(`dalaoqu-submissions-${a.id}.csv`, csv);
});
