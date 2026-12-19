import { z } from "zod";
import { LIMITS } from "@dalaoqu/shared";
import { created, ok, readBody, route } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { getParticipant } from "@/lib/server/domain/rooms";
import { assertAssigned, assertCanWork } from "@/lib/server/domain/exam";
import { createSubmission, serializeStudentSubmission } from "@/lib/server/domain/submissions";

const body = z.object({
  assessmentProblemId: z.string().min(1).max(40),
  language: z.enum(["CPP", "PYTHON"]),
  source: z.string().min(1).max(LIMITS.maxSourceBytes),
  /** Client-generated key; retries with the same key return the original submission. */
  idempotencyKey: z.string().min(8).max(64).regex(/^[a-zA-Z0-9_-]+$/),
});

/**
 * POST /api/v1/submissions/submit — graded submission. Attempt counting,
 * limits and scoring are decided on the server only.
 */
export const POST = route(async ({ req }) => {
  const p = await getParticipant();
  await rateLimit(`submit:${p.id}`, 20, 60);
  const b = await readBody(req, body, LIMITS.maxSourceBytes + 4096);
  assertAssigned(p, b.assessmentProblemId);
  assertCanWork(p);
  const { submission, duplicate } = await createSubmission({
    participantId: p.id,
    assessmentProblemId: b.assessmentProblemId,
    language: b.language,
    source: b.source,
    idempotencyKey: b.idempotencyKey,
  });
  const data = { ...serializeStudentSubmission(submission), duplicate };
  return duplicate ? ok(data) : created(data);
});
