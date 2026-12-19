import "server-only";
import { prisma, Prisma } from "@dalaoqu/database";

const SENSITIVE = /pass|secret|token|key$|rawkey|accesskey|hash|cookie|authorization|apikey/i;

/** Remove anything that looks like a credential before it reaches the log. */
function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[depth]";
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrub(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE.test(k) ? "[redacted]" : scrub(v, depth + 1);
    return out;
  }
  if (typeof value === "string") return value.slice(0, 500);
  return value;
}

export interface AuditInput {
  actorId?: string | null;
  actorLabel?: string | null;
  action: string;
  targetType?: string;
  targetId?: string | null;
  schoolId?: string | null;
  metadata?: Record<string, unknown>;
  ip?: string | null;
}

/** Append-only platform audit event (DB trigger forbids UPDATE/DELETE). */
export async function audit(input: AuditInput, tx: Prisma.TransactionClient = prisma): Promise<void> {
  await tx.adminAuditLog.create({
    data: {
      actorId: input.actorId ?? null,
      actorLabel: input.actorLabel?.slice(0, 200) ?? null,
      action: input.action,
      targetType: input.targetType ?? null,
      targetId: input.targetId ?? null,
      schoolId: input.schoolId ?? null,
      metadata: scrub(input.metadata ?? {}) as Prisma.InputJsonValue,
      ip: input.ip ?? null,
    },
  });
}

export interface ActivityInput {
  schoolId?: string | null;
  userId?: string | null;
  type: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}

/** Teacher-facing activity feed and assessment history. */
export async function logActivity(input: ActivityInput, tx: Prisma.TransactionClient = prisma): Promise<void> {
  await tx.activityLog.create({
    data: {
      schoolId: input.schoolId ?? null,
      userId: input.userId ?? null,
      type: input.type,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: scrub(input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}
