import { prisma } from "@dalaoqu/database";
import { ApiError, noContent, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { logActivity } from "@/lib/server/audit";
import { getOwnedRoom, serializeTeacherRoom } from "@/lib/server/domain/monitor";
import { deleteRoomCascade } from "@/lib/server/domain/room-delete";

/** GET /api/v1/rooms/:roomId — teacher view of a room. */
export const GET = route<{ roomId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  return serializeTeacherRoom(await getOwnedRoom(ctx, params.roomId));
});

/**
 * DELETE /api/v1/rooms/:roomId — permanently delete a finished room with its submissions and
 * results. Only ended rooms (or rooms nobody joined yet) can be deleted; a running exam cannot.
 */
export const DELETE = route<{ roomId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const room = await getOwnedRoom(ctx, params.roomId);
  if (room.status !== "ENDED") {
    const joined = await prisma.roomParticipant.count({ where: { roomId: room.id } });
    if (room.status !== "WAITING" || joined > 0) throw new ApiError(409, "ROOM_ACTIVE", "End the examination before deleting the room");
  }
  const counts = await deleteRoomCascade(room.id);
  await logActivity({
    schoolId: ctx.schoolId,
    userId: ctx.user.id,
    type: "room.deleted",
    entityType: "room",
    entityId: room.id,
    metadata: { code: room.code, title: room.assessment.title, ...counts },
  });
  return noContent();
});
