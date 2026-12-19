import { z } from "zod";
import { prisma, Prisma } from "@dalaoqu/database";
import { route, readBody, E, created } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { hashPassword, passwordSchema } from "@/lib/server/password";
import { consumeActivation, hashKey, keyState } from "@/lib/server/keys";
import { audit, logActivity } from "@/lib/server/audit";
import { createSession, effectiveSchoolStatus } from "@/lib/server/session";
import { emailSchema, fullNameSchema, usernameSchema } from "@/lib/server/users";
import { getSettings } from "@/lib/server/settings";

const schema = z
  .object({
    fullName: fullNameSchema,
    email: emailSchema,
    username: usernameSchema,
    password: passwordSchema,
    passwordConfirm: z.string(),
    schoolKey: z.string().trim().min(8).max(64),
    invitationKey: z.string().trim().min(8).max(64),
  })
  .refine((d) => d.password === d.passwordConfirm, { message: "PASSWORD_MISMATCH", path: ["passwordConfirm"] });

/**
 * Teacher self-registration. Requires a valid School Access Key AND a Teacher
 * Invitation Key for the same school. Everything happens in one transaction:
 * activation counters are consumed with conditional UPDATEs so concurrent
 * registrations cannot exceed key limits.
 */
export const POST = route(async ({ req, ip }) => {
  await rateLimit(`register:ip:${ip ?? "unknown"}`, 10, 900);
  const body = await readBody(req, schema, 16 * 1024);
  if (!(await getSettings()).teacherRegistrationOpen) throw E.forbidden("SCHOOL_NOT_ACTIVE", "Teacher registration is closed");

  const [schoolKey, inviteKey] = await Promise.all([
    prisma.accessKey.findUnique({ where: { keyHash: hashKey(body.schoolKey) } }),
    prisma.accessKey.findUnique({ where: { keyHash: hashKey(body.invitationKey) } }),
  ]);
  const now = new Date();
  if (!schoolKey || schoolKey.type !== "SCHOOL_ACCESS" || keyState(schoolKey, now) !== "ACTIVE") {
    await audit({ action: "auth.register_failed", metadata: { reason: "invalid_school_key", email: body.email }, ip });
    throw E.unprocessable("INVALID_SCHOOL_KEY", "School access key is invalid, expired, revoked or exhausted");
  }
  if (!inviteKey || inviteKey.type !== "TEACHER_INVITATION" || keyState(inviteKey, now) !== "ACTIVE") {
    await audit({ action: "auth.register_failed", schoolId: schoolKey.schoolId, metadata: { reason: "invalid_invitation_key", email: body.email }, ip });
    throw E.unprocessable("INVALID_INVITATION_KEY", "Teacher invitation key is invalid, expired, revoked or exhausted");
  }
  if (schoolKey.schoolId !== inviteKey.schoolId) {
    throw E.unprocessable("KEY_SCHOOL_MISMATCH", "Keys belong to different schools");
  }

  const [emailTaken, usernameTaken] = await Promise.all([
    prisma.user.findUnique({ where: { email: body.email }, select: { id: true } }),
    prisma.user.findUnique({ where: { username: body.username }, select: { id: true } }),
  ]);
  if (emailTaken) throw E.conflict("EMAIL_TAKEN", "E-mail already registered");
  if (usernameTaken) throw E.conflict("USERNAME_TAKEN", "Username already taken");

  const passwordHash = await hashPassword(body.password);

  const user = await prisma
    .$transaction(
      async (tx) => {
        const school = await tx.school.findUniqueOrThrow({ where: { id: schoolKey.schoolId } });
        const status = effectiveSchoolStatus(school);
        if (status !== "ACTIVE" && status !== "PENDING") {
          throw E.forbidden("SCHOOL_NOT_ACTIVE", "School is suspended or expired");
        }
        const license = await tx.license.findFirst({
          where: { schoolId: school.id, status: "ACTIVE" },
          orderBy: { createdAt: "desc" },
        });
        if (license?.maxTeachers != null) {
          const teachers = await tx.user.count({ where: { schoolId: school.id, role: "TEACHER" } });
          if (teachers >= license.maxTeachers) throw E.forbidden("SCHOOL_NOT_ACTIVE", "Teacher seat limit reached");
        }

        if (!(await consumeActivation(tx, schoolKey.id))) throw E.unprocessable("INVALID_SCHOOL_KEY", "School access key exhausted");
        if (!(await consumeActivation(tx, inviteKey.id))) throw E.unprocessable("INVALID_INVITATION_KEY", "Invitation key exhausted");

        const u = await tx.user.create({
          data: {
            email: body.email,
            username: body.username,
            fullName: body.fullName,
            passwordHash,
            role: "TEACHER",
            schoolId: school.id,
          },
        });
        await tx.accessKeyRedemption.createMany({
          data: [
            { accessKeyId: schoolKey.id, userId: u.id, ip },
            { accessKeyId: inviteKey.id, userId: u.id, ip },
          ],
        });
        if (school.status === "PENDING") {
          await tx.school.update({ where: { id: school.id }, data: { status: "ACTIVE" } });
          await audit({ actorId: u.id, actorLabel: u.email, action: "school.activated_by_key", targetType: "School", targetId: school.id, schoolId: school.id, ip }, tx);
        }
        await audit({ actorId: u.id, actorLabel: u.email, action: "key.redeemed", targetType: "AccessKey", targetId: schoolKey.id, schoolId: school.id, metadata: { keyType: "SCHOOL_ACCESS" }, ip }, tx);
        await audit({ actorId: u.id, actorLabel: u.email, action: "key.redeemed", targetType: "AccessKey", targetId: inviteKey.id, schoolId: school.id, metadata: { keyType: "TEACHER_INVITATION" }, ip }, tx);
        await audit({ actorId: u.id, actorLabel: u.email, action: "teacher.registered", targetType: "User", targetId: u.id, schoolId: school.id, metadata: { username: u.username }, ip }, tx);
        await logActivity({ schoolId: school.id, userId: u.id, type: "teacher.joined", entityType: "User", entityId: u.id, metadata: { fullName: u.fullName } }, tx);
        return u;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    )
    .catch((e) => {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
        throw E.conflict("EMAIL_TAKEN", "E-mail or username already registered");
      }
      throw e;
    });

  await createSession(user, { ip, userAgent: req.headers.get("user-agent") });
  return created({ id: user.id, redirect: "/teacher" });
});
