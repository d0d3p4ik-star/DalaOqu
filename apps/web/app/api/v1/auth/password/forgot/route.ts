import { z } from "zod";
import { prisma } from "@dalaoqu/database";
import { route, readBody } from "@/lib/server/api";
import { rateLimit } from "@/lib/server/rate-limit";
import { randomToken, sha256 } from "@/lib/server/crypto";
import { sendMail } from "@/lib/server/mailer";
import { audit } from "@/lib/server/audit";
import { env } from "@/lib/server/env";
import { emailSchema } from "@/lib/server/users";

const schema = z.object({ email: emailSchema });
const TOKEN_TTL_MIN = 30;

/** Always answers the same way so account existence is not revealed. */
export const POST = route(async ({ req, ip }) => {
  await rateLimit(`forgot:ip:${ip ?? "unknown"}`, 5, 900);
  const { email } = await readBody(req, schema, 4 * 1024);
  await rateLimit(`forgot:email:${email}`, 3, 3600);

  const user = await prisma.user.findUnique({ where: { email } });
  if (user && user.status === "ACTIVE") {
    const token = randomToken(32);
    await prisma.passwordResetToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
    await prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + TOKEN_TTL_MIN * 60_000) },
    });
    const link = `${env.appUrl}/reset-password?token=${encodeURIComponent(token)}`;
    await sendMail(
      user.email,
      "DalaOqu — сброс пароля / құпия сөзді қалпына келтіру / password reset",
      `Сброс пароля DalaOqu: ${link}\nСсылка действует ${TOKEN_TTL_MIN} минут.\n\nDalaOqu құпия сөзін қалпына келтіру: ${link}\nСілтеме ${TOKEN_TTL_MIN} минут жарамды.\n\nReset your DalaOqu password: ${link}\nThe link is valid for ${TOKEN_TTL_MIN} minutes.\n\nЕсли вы не запрашивали сброс, проигнорируйте это письмо. / Егер сіз сұрамаған болсаңыз, бұл хатты елемеңіз. / If you did not request a reset, ignore this email.`,
    ).catch((e) => console.error("[mail] failed", e));
    await audit({ actorId: user.id, actorLabel: user.email, action: "auth.password_reset_requested", targetType: "User", targetId: user.id, schoolId: user.schoolId, ip });
  }
  return { sent: true };
});
