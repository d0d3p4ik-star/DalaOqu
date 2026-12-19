"use client";
import { createContext, useCallback, useContext, useMemo } from "react";
import { useRouter } from "next/navigation";
import { LOCALE_COOKIE, translate, type Dict, type Locale, type Vars } from "./config";

interface Ctx {
  locale: Locale;
  dict: Dict;
}
const I18nCtx = createContext<Ctx | null>(null);

export function I18nProvider({ locale, dict, children }: Ctx & { children: React.ReactNode }) {
  const value = useMemo(() => ({ locale, dict }), [locale, dict]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nCtx);
  if (!ctx) throw new Error("I18nProvider missing");
  const t = useCallback((key: string, vars?: Vars) => translate(ctx.dict, key, vars), [ctx.dict]);
  return { t, locale: ctx.locale };
}

export function useT() {
  return useI18n().t;
}

/** Persist the chosen language (cookie, 1 year) and re-render server components. */
export function useSetLocale() {
  const router = useRouter();
  return useCallback(
    (locale: Locale) => {
      document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
      document.documentElement.lang = locale;
      fetch("/api/v1/auth/locale", {
        method: "POST",
        headers: { "content-type": "application/json", "x-dalaoqu-csrf": "1" },
        body: JSON.stringify({ locale }),
      }).catch(() => {});
      router.refresh();
    },
    [router],
  );
}
