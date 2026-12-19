import { route } from "@/lib/server/api";
import { requireUser } from "@/lib/server/rbac";
import { revokeAllSessions } from "@/lib/server/session";
import { audit } from "@/lib/server/audit";

/** Sign out of every other device (session revocation). */
export const POST = route(async ({ ip }) => {
  const me = await requireUser({ allowPendingPasswordChange: true });
  await revokeAllSessions(me.id, me.sessionId);
  await audit({ actorId: me.id, actorLabel: me.email, action: "auth.sessions_revoked", targetType: "User", targetId: me.id, schoolId: me.schoolId, ip });
  return { revoked: true };
});
