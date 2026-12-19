import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { LIMITS } from "@dalaoqu/shared";
import { readBody, route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { getParticipant } from "@/lib/server/domain/rooms";
import { assertAssigned, assertCanWork } from "@/lib/server/domain/exam";

const body = z.object({
  assessmentProblemId: z.string().min(1).max(40),
  code: z.string().max(LIMITS.maxSourceBytes),
});

/** PUT /api/v1/exam/drafts — autosave the code draft (restored after refresh; auto-submitted at expiry if enabled). */
export const PUT = route(async ({ req }) => {
  const p = await getParticipant();
  await rateLimit(`draft:${p.id}`, 120, 60);
  const b = await readBody(req, body, LIMITS.maxSourceBytes + 4096);
  assertAssigned(p, b.assessmentProblemId);
  assertCanWork(p);
  const d = await prisma.codeDraft.upsert({
    where: { participantId_assessmentProblemId: { participantId: p.id, assessmentProblemId: b.assessmentProblemId } },
    create: { participantId: p.id, assessmentProblemId: b.assessmentProblemId, language: p.room.assessment.language, code: b.code },
    update: { code: b.code },
    select: { updatedAt: true },
  });
  return { savedAt: d.updatedAt };
});
