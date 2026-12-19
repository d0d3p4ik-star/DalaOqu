import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { classStatistics, getOwnedClass } from "@/lib/server/domain/classes";

/** GET /api/v1/classes/:classId/statistics */
export const GET = route<{ classId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const c = await getOwnedClass(ctx, params.classId);
  return classStatistics(ctx, c.id);
});
