import { z } from "zod";
import { cookies } from "next/headers";
import { prisma } from "@dalaoqu/database";
import { route, readBody } from "@/lib/server/api";
import { getSessionUser } from "@/lib/server/session";
import { LOCALES, LOCALE_COOKIE } from "@/lib/i18n/config";

const schema = z.object({ locale: z.enum(LOCALES) });

/** Persist the interface language (cookie for everyone, profile for signed-in users). */
export const POST = route(async ({ req }) => {
  const { locale } = await readBody(req, schema, 1024);
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  const user = await getSessionUser();
  if (user) await prisma.user.update({ where: { id: user.id }, data: { locale } });
  return { locale };
});
