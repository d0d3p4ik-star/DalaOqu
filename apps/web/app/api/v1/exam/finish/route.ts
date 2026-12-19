import { prisma } from "@dalaoqu/database";
import { ApiError, route } from "@/lib/server/api";
import { recomputeParticipantResult } from "@/lib/server/domain/grading";
import { getParticipant } from "@/lib/server/domain/rooms";

/** POST /api/v1/exam/finish — the student finishes early; no further submissions are accepted. */
export const POST = route(async () => {
  const p = await getParticipant();
  if (p.room.status === "WAITING") throw new ApiError(409, "ROOM_NOT_RUNNING", "The examination has not started");
  if (p.status !== "FINISHED") {
    await prisma.$transaction(async (tx) => {
      await tx.roomParticipant.update({ where: { id: p.id }, data: { status: "FINISHED", finishedAt: p.finishedAt ?? new Date() } });
      await recomputeParticipantResult(tx, p.id);
    });
  }
  return { finished: true };
});
