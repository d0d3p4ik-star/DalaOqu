import "server-only";
import { prisma } from "@dalaoqu/database";

/**
 * Permanently delete one room with everything recorded in it (participants, submissions,
 * results, drafts, integrity events, timer) in one transaction. The assessment and its
 * problems are kept, so the teacher can open a new room for the same work.
 */
export async function deleteRoomCascade(roomId: string) {
  return prisma.$transaction(
    async (tx) => {
      const participants = await tx.roomParticipant.findMany({ where: { roomId }, select: { id: true } });
      const participantIds = participants.map((p) => p.id);
      const results = await tx.assessmentResult.deleteMany({ where: { roomId } });
      // judge jobs of submissions cascade with the submissions; custom runs are owned by the participant
      const submissions = await tx.submission.deleteMany({ where: { roomId } });
      await tx.judgeJob.deleteMany({ where: { ownerParticipantId: { in: participantIds } } });
      await tx.room.delete({ where: { id: roomId } }); // cascades participants, states, drafts, events, timer
      return { participants: participantIds.length, submissions: submissions.count, results: results.count };
    },
    { timeout: 30_000, maxWait: 10_000 },
  );
}
