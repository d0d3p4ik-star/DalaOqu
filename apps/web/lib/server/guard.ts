import "server-only";
import { redirect } from "next/navigation";
import type { Role } from "@dalaoqu/database";
import { getSessionUser } from "./session";
import { homeFor } from "./users";

/**
 * Page-level guard for server layouts. This is a convenience redirect only —
 * every API endpoint performs its own authorization.
 */
export async function requirePageRole(role: Role, nextPath: string) {
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  if (user.status !== "ACTIVE") redirect("/login");
  if (user.mustChangePassword) redirect("/account/password");
  if (user.role !== role) redirect(homeFor(user.role));
  return {
    user,
    shellUser: {
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      schoolName: user.school?.name ?? null,
      schoolStatus: user.school?.effectiveStatus ?? null,
    },
  };
}
