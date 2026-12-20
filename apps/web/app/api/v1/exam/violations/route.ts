import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readBody, route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { getParticipant } from "@/lib/server/domain/rooms";
import { parseSecurity } from "@/lib/server/domain/assessments";

const body = z.object({
  type: z.enum(["TAB_HIDDEN", "WINDOW_BLUR", "FULLSCREEN_EXIT", "FULLSCREEN_DECLINED", "PASTE_LARGE", "TAB_RETURNED", "WINDOW_RETURNED", "FULLSCREEN_RETURNED"]),
  durationMs: z.number().int().min(0).max(24 * 3600_000).optional(),
  clientTimestamp: z.string().datetime().optional(),
  metadata: z.record(z.string(), z.union([z.string().max(200), z.number(), z.boolean()])).optional(),
});

/**
 * POST /api/v1/exam/violations — record an integrity observation (tab hidden, focus lost,
 * fullscreen exit). These are observations for the teacher's review, not proof of cheating.
 * Level 1 = warning, 2 = stronger warning, 3+ = teacher notification (+ flag at the threshold).
 */
export const POST = route(async ({ req }) => {
  const p = await getParticipant();
  await rateLimit(`violation:${p.id}`, 30, 60);
  const b = await readBody(req, body, 8 * 1024);
  const security = parseSecurity(p.room.assessment.security);
  if (!security.trackFocus || p.room.status !== "RUNNING" || p.status !== "ACTIVE") {
    return { recorded: false, level: 0, count: p.violationCount, flagged: p.flagged };
  }
  // Returning to the exam is logged for the teacher but is not a violation.
  if (b.type.endsWith("_RETURNED")) {
    await prisma.violationLog.create({
      data: {
        participantId: p.id,
        roomId: p.roomId,
        type: b.type,
        level: 0,
        durationMs: b.durationMs ?? null,
        clientTimestamp: b.clientTimestamp ? new Date(b.clientTimestamp) : null,
        metadata: b.metadata ?? {},
      },
    });
    return { recorded: true, level: 0, count: p.violationCount, flagged: p.flagged };
  }
  const updated = await prisma.$transaction(async (tx) => {
    const u = await tx.roomParticipant.update({ where: { id: p.id }, data: { violationCount: { increment: 1 } }, select: { violationCount: true } });
    const level = Math.min(3, u.violationCount);
    const flagged = u.violationCount >= security.flagThreshold;
    if (flagged && !p.flagged) await tx.roomParticipant.update({ where: { id: p.id }, data: { flagged: true } });
    await tx.violationLog.create({
      data: {
        participantId: p.id,
        roomId: p.roomId,
        type: b.type,
        level,
        durationMs: b.durationMs ?? null,
        clientTimestamp: b.clientTimestamp ? new Date(b.clientTimestamp) : null,
        metadata: b.metadata ?? {},
      },
    });
    return { level, count: u.violationCount, flagged: flagged || p.flagged };
  });
  return { recorded: true, ...updated };
});
