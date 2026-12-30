import { getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { DocList, DocPage, DocSection } from "@/components/public/doc-page";

export async function generateMetadata() {
  const { t } = await getT();
  return pageMetadata("/terms", t("public.footer.terms"), "public.seo.termsDescription");
}

const SECTIONS = { service: 3, accounts: 4, conduct: 4, integrity: 3, availability: 3 } as const;

export default async function TermsPage() {
  const { t } = await getT();
  return (
    <DocPage title={t("public.termsPage.title")} intro={t("public.termsPage.intro")}>
      {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((k) => (
        <DocSection key={k} title={t(`public.termsPage.${k}.title`)}>
          <DocList items={Array.from({ length: SECTIONS[k] }, (_, i) => t(`public.termsPage.${k}.items.i${i + 1}`))} />
        </DocSection>
      ))}
      <p className="text-[13px] text-muted">{t("public.legalNote")}</p>
    </DocPage>
  );
}
