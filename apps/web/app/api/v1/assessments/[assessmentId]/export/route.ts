import { z } from "zod";
import { toCsv } from "@dalaoqu/shared";
import { csvResponse, readQuery, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { assertOwnsAssessment } from "@/lib/server/domain/assessments";
import { assessmentResults } from "@/lib/server/domain/results";

/** GET /api/v1/assessments/:assessmentId/export — results as CSV (UTF-8 with BOM, opens in Excel/LibreOffice). */
export const GET = route<{ assessmentId: string }>(async ({ req, params }) => {
  const ctx = await requireTeacher();
  const a = await assertOwnsAssessment(ctx, params.assessmentId);
  const q = readQuery(req, z.object({ roomId: z.string().max(40).optional() }));
  const r = await assessmentResults(a.id, q.roomId);
  const csv = toCsv(
    ["rank", "participant", "student_code", "room", "points", "max_points", "percent", "solved", "problems", "submissions", "time_spent_sec", "completed", "focus_events", "flagged_for_review"],
    r.rows.map((x) => [
      x.rank,
      x.displayName,
      x.studentCode ?? "",
      x.roomCode,
      x.totalPoints,
      x.maxPoints,
      Math.round(x.percent * 1000) / 10,
      x.solved,
      x.problemCount,
      x.submissions,
      x.timeSpentSec ?? "",
      x.completed ? "yes" : "no",
      x.violationCount,
      x.flagged ? "yes" : "no",
    ]),
  );
  return csvResponse(`dalaoqu-results-${a.id}.csv`, csv);
});
