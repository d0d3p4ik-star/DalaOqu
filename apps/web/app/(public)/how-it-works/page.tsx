import { getT } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/seo";
import { DocList, DocPage, DocSection } from "@/components/public/doc-page";

export async function generateMetadata() {
  const { t } = await getT();
  return pageMetadata("/how-it-works", t("public.nav.howItWorks"), "public.seo.howDescription");
}

export default async function HowItWorksPage() {
  const { t } = await getT();
  const list = (k: string, n: number) => Array.from({ length: n }, (_, i) => t(`public.howPage.${k}.items.i${i + 1}`));
  return (
    <DocPage eyebrow={t("public.nav.howItWorks")} title={t("public.howPage.title")} intro={t("public.howPage.intro")}>
      <DocSection title={t("public.howPage.lifecycle.title")}>
        <ol className="space-y-3">
          {list("lifecycle", 6).map((s, i) => (
            <li key={i} className="flex gap-3">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-strong font-mono text-[12px]">{i + 1}</span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      </DocSection>
      <DocSection title={t("public.howPage.scoring.title")}>
        <p>{t("public.howPage.scoring.text")}</p>
        <div className="overflow-hidden rounded-lg border border-line bg-card">
          <table className="w-full text-[13.5px]">
            <tbody>
              {["first", "second", "third", "never"].map((k) => (
                <tr key={k} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5">{t(`public.howPage.scoring.${k}`)}</td>
                  <td className="px-4 py-2.5 text-right font-semibold tnum">{k === "first" ? 3 : k === "second" ? 2 : k === "third" ? 1 : 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[13px] text-muted">{t("public.howPage.scoring.note")}</p>
      </DocSection>
      <DocSection title={t("public.howPage.architecture.title")}>
        <p>{t("public.howPage.architecture.text")}</p>
        <DocList items={list("architecture", 4)} />
      </DocSection>
      <DocSection title={t("public.howPage.judge.title")}>
        <DocList items={list("judge", 5)} />
      </DocSection>
      <DocSection title={t("public.howPage.limits.title")}>
        <DocList items={list("limits", 4)} />
      </DocSection>
    </DocPage>
  );
}
