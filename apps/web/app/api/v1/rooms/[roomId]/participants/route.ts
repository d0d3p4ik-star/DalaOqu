import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedRoom, participantsOverview } from "@/lib/server/domain/monitor";
import { reconcilePendingSubmissions } from "@/lib/server/judge/jobs";
import { timerView } from "@/lib/server/domain/rooms";

/** GET /api/v1/rooms/:roomId/participants — live monitor table (polled every 2–3 s). */
export const GET = route<{ roomId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const room = await getOwnedRoom(ctx, params.roomId);
  await reconcilePendingSubmissions({ roomId: room.id }, 20);
  return { status: room.status, timer: timerView(room.timer), participants: await participantsOverview(room.id) };
});
