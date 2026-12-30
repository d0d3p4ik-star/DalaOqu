import { getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { ButtonLink } from "@/components/ui/button";
import { DocList, DocPage, DocSection } from "@/components/public/doc-page";

export async function generateMetadata() {
  const { t } = await getT();
  return pageMetadata("/features", t("public.nav.features"), "public.seo.featuresDescription");
}

const SECTIONS = { teachers: 6, students: 5, judge: 5, integrity: 4, admin: 5, language: 4 } as const;

export default async function FeaturesPage() {
  const { t } = await getT();
  return (
    <DocPage eyebrow={t("public.nav.features")} title={t("public.featuresPage.title")} intro={t("public.featuresPage.intro")}>
      {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((k) => (
        <DocSection key={k} title={t(`public.featuresPage.${k}.title`)}>
          <DocList items={Array.from({ length: SECTIONS[k] }, (_, i) => t(`public.featuresPage.${k}.items.i${i + 1}`))} />
        </DocSection>
      ))}
      <div className="flex flex-wrap gap-3 pt-2">
        <ButtonLink href="/register">{t("public.hero.cta")}</ButtonLink>
        <ButtonLink href="/how-it-works" variant="secondary">{t("public.nav.howItWorks")}</ButtonLink>
      </div>
    </DocPage>
  );
}
