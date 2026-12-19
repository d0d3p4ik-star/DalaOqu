import "server-only";
import { cookies } from "next/headers";
import { dictionaries } from "@/locales";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, translate, type Locale, type Vars } from "./config";

export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : DEFAULT_LOCALE;
}

export async function getT() {
  const locale = await getLocale();
  const dict = dictionaries[locale];
  return {
    locale,
    dict,
    t: (key: string, vars?: Vars) => translate(dict, key, vars, dictionaries[DEFAULT_LOCALE]),
  };
}
