import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n/config";
import { PUBLIC_PATHS, languageAlternates, localizedUrl } from "@/lib/seo";

const PRIORITY: Record<string, number> = { "/": 1, "/features": 0.9, "/how-it-works": 0.9, "/about": 0.8, "/join": 0.6, "/login": 0.5, "/register": 0.5, "/privacy": 0.3, "/terms": 0.3 };

/** Every public page in every language, with hreflang alternates. */
export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PATHS.flatMap((path) =>
    LOCALES.map((l) => ({
      url: localizedUrl(path, l),
      lastModified: new Date(),
      changeFrequency: path === "/" ? ("weekly" as const) : ("monthly" as const),
      priority: PRIORITY[path] ?? 0.5,
      alternates: { languages: languageAlternates(path).languages },
    })),
  );
}
