import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { readQuery, route } from "@/lib/server/api";
import { getParticipant } from "@/lib/server/domain/rooms";
import { examState, problemOrderOf } from "@/lib/server/domain/exam";

/**
 * GET /api/v1/exam/state — the participant's own examination state, polled every
 * 2–3 seconds (doubles as heartbeat for the teacher's connection indicator).
 */
export const GET = route(async ({ req }) => {
  const p = await getParticipant();
  const q = readQuery(req, z.object({ current: z.string().max(40).optional() }));
  const now = new Date();
  const update: { lastSeenAt?: Date; currentProblemId?: string } = {};
  if (now.getTime() - p.lastSeenAt.getTime() > 4000) update.lastSeenAt = now;
  if (q.current && q.current !== p.currentProblemId && problemOrderOf(p).includes(q.current)) update.currentProblemId = q.current;
  if (Object.keys(update).length) await prisma.roomParticipant.update({ where: { id: p.id }, data: update });
  return examState({ ...p, ...update });
});
