import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { aiQuota } from "@/lib/server/ai/gemini";

/** GET /api/v1/ai/status — whether AI generation is available and the teacher's remaining daily quota. */
export const GET = route(async () => {
  const ctx = await requireTeacher();
  return aiQuota(ctx.user.id);
});
