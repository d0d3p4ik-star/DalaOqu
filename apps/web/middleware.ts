import { NextResponse, type NextRequest } from "next/server";
import { LOCALES, LOCALE_COOKIE } from "@/lib/i18n/config";

/**
 * `?lang=kk` / `?lang=en` opens a public page in that language (used by search engines
 * through hreflang links and by shared links) and remembers the choice in the cookie.
 */
export function middleware(req: NextRequest) {
  const lang = req.nextUrl.searchParams.get("lang");
  if (!lang || !(LOCALES as readonly string[]).includes(lang)) return NextResponse.next();
  const headers = new Headers(req.headers);
  const others = (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .filter((c) => c && !c.startsWith(`${LOCALE_COOKIE}=`));
  headers.set("cookie", [...others, `${LOCALE_COOKIE}=${lang}`].join("; "));
  const res = NextResponse.next({ request: { headers } });
  res.cookies.set(LOCALE_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  return res;
}

export const config = { matcher: ["/((?!api|_next|brand|monaco|.*\\..*).*)"] };
