import { timerActionRoute } from "@/lib/server/domain/room-actions";

/** POST /api/v1/rooms/:roomId/resume — teacher timer control (server-authoritative). */
export const POST = timerActionRoute("resume");
