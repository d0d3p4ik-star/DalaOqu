import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedRoom, serializeTeacherRoom } from "@/lib/server/domain/monitor";

/** GET /api/v1/rooms/:roomId — teacher view of a room. */
export const GET = route<{ roomId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  return serializeTeacherRoom(await getOwnedRoom(ctx, params.roomId));
});
