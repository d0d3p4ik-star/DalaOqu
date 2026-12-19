import { route } from "@/lib/server/api";
import { requireUser } from "@/lib/server/rbac";
import { workerHealth } from "@/lib/server/judge/client";
import { env } from "@/lib/server/env";

/** GET /api/v1/judge/health — Judge Worker availability for teacher/admin dashboards. */
export const GET = route(async () => {
  await requireUser({ roles: ["TEACHER", "SUPER_ADMIN"] });
  if (!env.judgeUrl || !env.judgeSecret) return { configured: false, available: false, health: null };
  const health = await workerHealth();
  return { configured: true, available: !!health, health };
});
