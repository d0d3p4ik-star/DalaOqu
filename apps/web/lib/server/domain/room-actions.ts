import "server-only";
import { route } from "../api";
import { requireTeacher } from "../rbac";
import { getOwnedRoom, serializeTeacherRoom } from "./monitor";
import { transitionTimer, type TimerAction } from "./rooms";

/** Factory for POST /rooms/:roomId/{start,pause,resume,end}. Only the owning teacher controls the timer. */
export function timerActionRoute(action: TimerAction) {
  return route<{ roomId: string }>(async ({ params }) => {
    // starting requires an active school; pausing/ending an exam in progress is always allowed
    const ctx = await requireTeacher({ write: action === "start" });
    await getOwnedRoom(ctx, params.roomId);
    await transitionTimer(params.roomId, action, ctx.user.id);
    return serializeTeacherRoom(await getOwnedRoom(ctx, params.roomId));
  });
}
