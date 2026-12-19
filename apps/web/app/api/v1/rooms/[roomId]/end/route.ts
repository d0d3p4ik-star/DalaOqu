import { timerActionRoute } from "@/lib/server/domain/room-actions";

/** POST /api/v1/rooms/:roomId/end — teacher timer control (server-authoritative). */
export const POST = timerActionRoute("end");
