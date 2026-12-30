import { getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { DocList, DocPage, DocSection } from "@/components/public/doc-page";

export async function generateMetadata() {
  const { t } = await getT();
  return pageMetadata("/privacy", t("public.footer.privacy"), "public.seo.privacyDescription");
}

const SECTIONS = { collected: 5, purpose: 4, students: 4, storage: 4, rights: 3 } as const;

export default async function PrivacyPage() {
  const { t } = await getT();
  return (
    <DocPage title={t("public.privacyPage.title")} intro={t("public.privacyPage.intro")}>
      {(Object.keys(SECTIONS) as (keyof typeof SECTIONS)[]).map((k) => (
        <DocSection key={k} title={t(`public.privacyPage.${k}.title`)}>
          <DocList items={Array.from({ length: SECTIONS[k] }, (_, i) => t(`public.privacyPage.${k}.items.i${i + 1}`))} />
        </DocSection>
      ))}
      <p className="text-[13px] text-muted">{t("public.legalNote")}</p>
    </DocPage>
  );
}
