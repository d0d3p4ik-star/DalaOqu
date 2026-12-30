import "server-only";
import type { Metadata } from "next";
import { env } from "@/lib/server/env";
import { LOCALES, type Locale } from "@/lib/i18n/config";
import { getT } from "@/lib/i18n/server";

/** Public pages that search engines may index (everything else is behind sign-in). */
export const PUBLIC_PATHS = ["/", "/features", "/how-it-works", "/about", "/privacy", "/terms", "/join", "/login", "/register"] as const;

const OG_LOCALE: Record<Locale, string> = { ru: "ru_RU", kk: "kk_KZ", en: "en_US" };

export const siteUrl = () => env.appUrl;

/** Absolute URL of a public page in a given language (?lang= lets crawlers reach every language). */
export function localizedUrl(path: string, locale: Locale) {
  const base = `${siteUrl()}${path === "/" ? "/" : path}`;
  return locale === "ru" ? base : `${base}?lang=${locale}`;
}

/** hreflang alternates for one public page. */
export function languageAlternates(path: string) {
  return {
    canonical: undefined as string | undefined,
    languages: {
      ...Object.fromEntries(LOCALES.map((l) => [l, localizedUrl(path, l)])),
      "x-default": localizedUrl(path, "ru"),
    },
  };
}

/** Full metadata for a public page: localized title/description, canonical, hreflang, Open Graph, Twitter. */
export async function pageMetadata(path: string, title: string | null, descriptionKey: string): Promise<Metadata> {
  const { t, locale } = await getT();
  const description = t(descriptionKey);
  const fullTitle = title ?? t("public.seo.title");
  const alt = languageAlternates(path);
  return {
    title: title ? title : { absolute: fullTitle },
    description,
    keywords: t("public.seo.keywords").split(",").map((k) => k.trim()).filter(Boolean),
    // Next.js drops the query string of "/" URLs, so the landing page renders its own <SeoLinks />.
    ...(path === "/" ? {} : { alternates: { canonical: localizedUrl(path, locale), languages: alt.languages } }),
    openGraph: {
      type: "website",
      siteName: "DalaOqu",
      title: title ? `${title} · DalaOqu` : fullTitle,
      description,
      url: localizedUrl(path, locale),
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
      images: [{ url: `${siteUrl()}/opengraph-image`, width: 1200, height: 630, alt: "DalaOqu" }],
    },
    twitter: { card: "summary_large_image", title: title ? `${title} · DalaOqu` : fullTitle, description, images: [`${siteUrl()}/opengraph-image`] },
  };
}
