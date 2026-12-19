import { prisma } from "@dalaoqu/database";
import { route } from "@/lib/server/api";
import { logActivity } from "@/lib/server/audit";
import { clearParticipantCookie, findRoomId, getParticipant } from "@/lib/server/domain/rooms";

/**
 * POST /api/v1/rooms/:roomId/leave — the participant leaves the room. Submissions
 * and results are kept; the student can come back with the rejoin code.
 */
export const POST = route<{ roomId: string }>(async ({ params }) => {
  const roomId = await findRoomId(params.roomId);
  const p = await getParticipant({ roomId });
  if (p.status === "ACTIVE") await prisma.roomParticipant.update({ where: { id: p.id }, data: { status: "LEFT" } });
  await logActivity({ type: "room.participant_left", entityType: "room", entityId: roomId, metadata: { number: p.number } });
  await clearParticipantCookie();
  return { left: true };
});
