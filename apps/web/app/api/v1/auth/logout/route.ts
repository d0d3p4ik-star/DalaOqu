import { route } from "@/lib/server/api";
import { destroyCurrentSession } from "@/lib/server/session";

export const POST = route(async () => {
  await destroyCurrentSession();
  return { loggedOut: true };
});
