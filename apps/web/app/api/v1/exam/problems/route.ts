import { ApiError, route } from "@/lib/server/api";
import { getParticipant } from "@/lib/server/domain/rooms";
import { examProblems } from "@/lib/server/domain/exam";

/** GET /api/v1/exam/problems — statements of the assigned problems (only once the exam has started). */
export const GET = route(async () => {
  const p = await getParticipant();
  if (p.room.status === "WAITING") throw new ApiError(409, "ROOM_NOT_RUNNING", "The examination has not started yet");
  return examProblems(p);
});
