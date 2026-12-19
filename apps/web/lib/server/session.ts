import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma, type Role, type SchoolStatus } from "@dalaoqu/database";
import { randomToken, sha256 } from "./crypto";
import { env } from "./env";

export const SESSION_COOKIE = "dq_session";
export const PARTICIPANT_COOKIE = "dq_participant";

const TTL_MS: Record<Role, number> = {
  SUPER_ADMIN: 12 * 3600_000,
  TEACHER: 7 * 24 * 3600_000,
  STUDENT: 7 * 24 * 3600_000,
};

export interface AuthUser {
  id: string;
  sessionId: string;
  email: string;
  username: string;
  fullName: string;
  role: Role;
  status: "ACTIVE" | "SUSPENDED";
  schoolId: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  locale: string;
  school: { id: string; name: string; slug: string; status: SchoolStatus; effectiveStatus: SchoolStatus } | null;
}

export function effectiveSchoolStatus(s: { status: SchoolStatus; expiresAt: Date | null }, now = new Date()): SchoolStatus {
  if (s.status === "ACTIVE" && s.expiresAt && s.expiresAt.getTime() < now.getTime()) return "EXPIRED";
  return s.status;
}

export async function createSession(
  user: { id: string; role: Role },
  meta: { ip: string | null; userAgent: string | null },
): Promise<void> {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + TTL_MS[user.role]);
  await prisma.session.create({
    data: {
      tokenHash: sha256(token),
      userId: user.id,
      expiresAt,
      ip: meta.ip,
      userAgent: meta.userAgent?.slice(0, 300) ?? null,
    },
  });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env.secureCookies,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

/** Resolve the current user from the session cookie (memoised per request). */
export const getSessionUser = cache(async (): Promise<AuthUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 200) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          username: true,
          fullName: true,
          role: true,
          status: true,
          schoolId: true,
          mustChangePassword: true,
          mfaEnabled: true,
          locale: true,
          school: { select: { id: true, name: true, slug: true, status: true, expiresAt: true } },
        },
      },
    },
  });
  const now = new Date();
  if (!session || session.revokedAt || session.expiresAt <= now) return null;
  if (now.getTime() - session.lastSeenAt.getTime() > 5 * 60_000) {
    await prisma.session.update({ where: { id: session.id }, data: { lastSeenAt: now } }).catch(() => {});
  }
  const u = session.user;
  return {
    id: u.id,
    sessionId: session.id,
    email: u.email,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    status: u.status,
    schoolId: u.schoolId,
    mustChangePassword: u.mustChangePassword,
    mfaEnabled: u.mfaEnabled,
    locale: u.locale,
    school: u.school
      ? {
          id: u.school.id,
          name: u.school.name,
          slug: u.school.slug,
          status: u.school.status,
          effectiveStatus: effectiveSchoolStatus(u.school, now),
        }
      : null,
  };
});

export async function destroyCurrentSession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.updateMany({ where: { tokenHash: sha256(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }
  jar.delete(SESSION_COOKIE);
}

export async function revokeAllSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await prisma.session.updateMany({
    where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    data: { revokedAt: new Date() },
  });
}
