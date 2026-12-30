import { getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { AttributionText, CREATOR_INSTAGRAM, BrandLogo, Wordmark } from "@/components/brand";
import { DocList, DocPage, DocSection } from "@/components/public/doc-page";

export async function generateMetadata() {
  const { t } = await getT();
  return pageMetadata("/about", t("public.nav.about"), "public.seo.aboutDescription");
}

export default async function AboutPage() {
  const { t } = await getT();
  return (
    <DocPage eyebrow={t("public.nav.about")} title={t("public.aboutPage.title")} intro={t("public.aboutPage.intro")}>
      <DocSection title={t("public.aboutPage.mission.title")}>
        <p>{t("public.aboutPage.mission.text")}</p>
      </DocSection>
      <DocSection title={t("public.aboutPage.principles.title")}>
        <DocList items={Array.from({ length: 5 }, (_, i) => t(`public.aboutPage.principles.items.i${i + 1}`))} />
      </DocSection>
      <DocSection title={t("public.aboutPage.name.title")}>
        <p>{t("public.aboutPage.name.text")}</p>
      </DocSection>
      <section className="rounded-xl border border-line bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <Wordmark href={null} size="lg" />
            <p className="mt-3 text-[14px] text-ink-2">{t("public.aboutPage.creator")}</p>
            <a href={CREATOR_INSTAGRAM} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13.5px] font-medium text-accent hover:underline">
              {t("public.aboutPage.instagram")} · @amirisimus
            </a>
            <p className="mt-1 text-[13px] text-muted"><AttributionText /></p>
          </div>
          <BrandLogo height={44} />
        </div>
      </section>
    </DocPage>
  );
}
