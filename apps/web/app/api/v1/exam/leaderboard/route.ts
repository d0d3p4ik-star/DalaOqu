import { prisma } from "@dalaoqu/database";
import { E, route } from "@/lib/server/api";
import { getParticipant } from "@/lib/server/domain/rooms";
import { leaderboardVisible } from "@/lib/server/domain/exam";

/** GET /api/v1/exam/leaderboard — only when the teacher enabled it (hidden by default). Names and points only. */
export const GET = route(async () => {
  const p = await getParticipant();
  if (!leaderboardVisible(p)) throw E.forbidden("FORBIDDEN", "Leaderboard is hidden");
  const rows = await prisma.roomParticipant.findMany({
    where: { roomId: p.roomId },
    select: { id: true, displayName: true, states: { select: { points: true, solved: true } } },
  });
  return rows
    .map((r) => ({
      isMe: r.id === p.id,
      displayName: r.displayName,
      totalPoints: Math.round(r.states.reduce((n, s) => n + s.points, 0) * 100) / 100,
      solved: r.states.filter((s) => s.solved).length,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || b.solved - a.solved)
    .map((r, i) => ({ rank: i + 1, ...r }));
});
