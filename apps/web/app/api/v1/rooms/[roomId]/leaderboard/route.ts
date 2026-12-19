import { route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { getOwnedRoom, participantsOverview } from "@/lib/server/domain/monitor";

/** GET /api/v1/rooms/:roomId/leaderboard — always available to the room's teacher. */
export const GET = route<{ roomId: string }>(async ({ params }) => {
  const ctx = await requireTeacher();
  const room = await getOwnedRoom(ctx, params.roomId);
  const rows = await participantsOverview(room.id);
  return rows
    .sort((a, b) => b.totalPoints - a.totalPoints || b.solved - a.solved || a.submissions - b.submissions)
    .map((p, i) => ({ rank: i + 1, participantId: p.id, displayName: p.displayName, totalPoints: p.totalPoints, solved: p.solved, submissions: p.submissions }));
});
