import { timerActionRoute } from "@/lib/server/domain/room-actions";

/** POST /api/v1/rooms/:roomId/pause — teacher timer control (server-authoritative). */
export const POST = timerActionRoute("pause");
