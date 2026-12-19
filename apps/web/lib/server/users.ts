import "server-only";
import { z } from "zod";
import type { Role } from "@dalaoqu/database";
import type { AuthUser } from "./session";

export function homeFor(role: Role): string {
  return role === "SUPER_ADMIN" ? "/admin" : role === "TEACHER" ? "/teacher" : "/student";
}

export function publicUser(u: AuthUser) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    fullName: u.fullName,
    role: u.role,
    mustChangePassword: u.mustChangePassword,
    mfaEnabled: u.mfaEnabled,
    locale: u.locale,
    school: u.school ? { id: u.school.id, name: u.school.name, status: u.school.effectiveStatus } : null,
    home: homeFor(u.role),
  };
}

export const emailSchema = z.string().trim().toLowerCase().email("INVALID_EMAIL").max(200);
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9_.-]+$/, "INVALID_USERNAME");
export const fullNameSchema = z.string().trim().min(2).max(120);
