import "server-only";
import type { Role } from "@dalaoqu/database";
import { ApiError, E } from "./api";
import { getSessionUser, type AuthUser } from "./session";

interface RequireOpts {
  roles?: Role[];
  /** Allow access while a forced password change is pending (auth endpoints only). */
  allowPendingPasswordChange?: boolean;
}

/** Server-side authentication + role check. Never rely on frontend route guards. */
export async function requireUser(opts: RequireOpts = {}): Promise<AuthUser> {
  const user = await getSessionUser();
  if (!user) throw E.unauthenticated();
  if (user.status !== "ACTIVE") throw E.forbidden("ACCOUNT_SUSPENDED", "Account suspended");
  if (user.mustChangePassword && !opts.allowPendingPasswordChange) {
    throw E.forbidden("PASSWORD_CHANGE_REQUIRED", "Password change required");
  }
  if (opts.roles && !opts.roles.includes(user.role)) throw E.forbidden();
  return user;
}

export function requireSuperAdmin() {
  return requireUser({ roles: ["SUPER_ADMIN"] });
}

export interface TeacherCtx {
  user: AuthUser;
  schoolId: string;
}

/**
 * Teacher guard with tenant context. `write: true` additionally enforces that
 * the school is ACTIVE (suspended/expired schools are read-only: history is
 * preserved but nothing new can be created, published or started).
 */
export async function requireTeacher(opts: { write?: boolean } = {}): Promise<TeacherCtx> {
  const user = await requireUser({ roles: ["TEACHER"] });
  if (!user.school || !user.schoolId) throw E.forbidden();
  if (opts.write && user.school.effectiveStatus !== "ACTIVE") {
    throw new ApiError(403, "SCHOOL_SUSPENDED", "School is not active");
  }
  return { user, schoolId: user.schoolId };
}

export async function requireStudentUser() {
  const user = await requireUser({ roles: ["STUDENT"] });
  if (!user.schoolId) throw E.forbidden();
  return user;
}
