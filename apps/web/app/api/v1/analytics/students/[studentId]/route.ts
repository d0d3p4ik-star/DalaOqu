import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getVisibleStudent } from "@/lib/server/domain/classes";
import { studentAnalytics } from "@/lib/server/domain/analytics";

/** GET /api/v1/analytics/students/:studentId — progress of a roster student in this teacher's assessments. */
export const GET = route<{ studentId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const s = await getVisibleStudent(ctx, params.studentId);
  return { student: { id: s.id, fullName: s.fullName, studentCode: s.studentCode }, ...(await studentAnalytics(ctx.user.id, s.id)) };
});
