import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readBody, E } from "./api";
import { requireSuperAdmin } from "./rbac";
import { audit } from "./audit";
import { getSchoolOr404, serializeSchool } from "./admin";

const reasonSchema = z.object({ reason: z.string().trim().max(500).optional() });

/**
 * Suspension never deletes data: it flips the status, which every protected
 * teacher write operation checks (requireTeacher({ write: true })).
 */
export async function setSchoolStatus(req: NextRequest, schoolId: string, target: "ACTIVE" | "SUSPENDED", ip: string | null) {
  const admin = await requireSuperAdmin();
  const { reason } = await readBody(req, reasonSchema, 4096);
  const before = await getSchoolOr404(schoolId);
  if (before.status === target) throw E.conflict("INVALID_TRANSITION", `School already ${target}`);
  const s = await prisma.school.update({ where: { id: schoolId }, data: { status: target } });
  await audit({
    actorId: admin.id,
    actorLabel: admin.email,
    action: target === "SUSPENDED" ? "school.suspended" : before.status === "SUSPENDED" ? "school.reactivated" : "school.activated",
    targetType: "School",
    targetId: s.id,
    schoolId: s.id,
    metadata: { from: before.status, to: target, reason: reason ?? null },
    ip,
  });
  return serializeSchool(s);
}
