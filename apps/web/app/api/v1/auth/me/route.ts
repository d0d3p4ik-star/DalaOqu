import { route } from "@/lib/server/api";
import { requireUser } from "@/lib/server/rbac";
import { publicUser } from "@/lib/server/users";

export const GET = route(async () => {
  const user = await requireUser({ allowPendingPasswordChange: true });
  return { user: publicUser(user) };
});
