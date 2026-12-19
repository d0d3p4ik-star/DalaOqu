import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { classStatistics, getOwnedClass } from "@/lib/server/domain/classes";
import { topicAnalytics } from "@/lib/server/domain/analytics";

/** GET /api/v1/analytics/classes/:classId — class performance and topic breakdown. */
export const GET = route<{ classId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const c = await getOwnedClass(ctx, params.classId);
  const [stats, topics] = await Promise.all([
    classStatistics(ctx, c.id),
    topicAnalytics({ participant: { student: { classes: { some: { classId: c.id } } }, room: { assessment: { teacherId: ctx.user.id } } } }),
  ]);
  return { class: { id: c.id, name: c.name }, ...stats, topics };
});
