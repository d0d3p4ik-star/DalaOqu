import { prisma } from "@dalaoqu/database";
import { route, E } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";
import { serializeKey } from "@/lib/server/admin";

export const POST = route<{ keyId: string }>(async ({ params, ip }) => {
  const admin = await requireSuperAdmin();
  const key = await prisma.accessKey.findUnique({ where: { id: params.keyId } });
  if (!key) throw E.notFound("Key not found");
  if (key.status === "REVOKED") throw E.conflict("INVALID_TRANSITION", "Already revoked");
  const k = await prisma.accessKey.update({
    where: { id: key.id },
    data: { status: "REVOKED", revokedAt: new Date() },
    include: { school: { select: { name: true } }, createdBy: { select: { fullName: true } } },
  });
  await audit({ actorId: admin.id, actorLabel: admin.email, action: "key.revoked", targetType: "AccessKey", targetId: key.id, schoolId: key.schoolId, metadata: { keyType: key.type, hint: key.keyHint }, ip });
  return serializeKey(k);
});
