import { prisma } from "@dalaoqu/database";
import { route, E, noContent } from "@/lib/server/api";
import { requireSuperAdmin } from "@/lib/server/rbac";
import { audit } from "@/lib/server/audit";

/**
 * DELETE /api/v1/admin/access-keys/:keyId — permanently remove a key.
 * Teachers who already registered with it keep their accounts; only the link
 * between the key and their registration is removed. The audit log keeps a record.
 */
export const DELETE = route<{ keyId: string }>(async ({ params, ip }) => {
  const admin = await requireSuperAdmin();
  const key = await prisma.accessKey.findUnique({ where: { id: params.keyId } });
  if (!key) throw E.notFound("Key not found");
  await prisma.$transaction(async (tx) => {
    const r = await tx.accessKeyRedemption.deleteMany({ where: { accessKeyId: key.id } });
    await tx.accessKey.delete({ where: { id: key.id } });
    await audit(
      { actorId: admin.id, actorLabel: admin.email, action: "key.deleted", targetType: "AccessKey", targetId: key.id, schoolId: key.schoolId, metadata: { keyType: key.type, hint: key.keyHint, activations: key.activations, redemptionsRemoved: r.count }, ip },
      tx,
    );
  });
  return noContent();
});
