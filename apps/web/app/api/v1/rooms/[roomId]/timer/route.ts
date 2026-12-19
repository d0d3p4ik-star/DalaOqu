import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { getSessionUser } from "@/lib/server/session";
import { findRoomId, syncRoom, timerView, tryGetParticipant } from "@/lib/server/domain/rooms";

/**
 * GET /api/v1/rooms/:roomId/timer — authoritative timer state (with server time so
 * clients can correct their clock offset). For the room's teacher or its participants.
 */
export const GET = route<{ roomId: string }>(async ({ params }) => {
  const roomId = await findRoomId(params.roomId);
  const [user, participant] = await Promise.all([getSessionUser(), tryGetParticipant()]);
  let allowed = participant?.roomId === roomId;
  if (!allowed && user?.role === "TEACHER") {
    allowed = (await prisma.room.count({ where: { id: roomId, assessment: { teacherId: user.id } } })) === 1;
  }
  if (!allowed) throw user || participant ? E.forbidden() : E.unauthenticated();
  await syncRoom(roomId);
  const t = await prisma.roomTimerState.findUnique({ where: { roomId } });
  return timerView(t);
});
