import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { topicAnalytics } from "@/lib/server/domain/analytics";

/** GET /api/v1/analytics/topics — topic performance across the teacher's official exams. */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  return topicAnalytics({ participant: { room: { assessment: { teacherId: ctx.user.id, schoolId: ctx.schoolId } } } });
});
