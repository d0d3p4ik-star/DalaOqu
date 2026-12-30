import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  ClipboardCheck,
  Code2,
  FileCode2,
  KeyRound,
  ListChecks,
  Lock,
  MonitorPlay,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
} from "lucide-react";
import { STARTER_CODE } from "@dalaoqu/shared";
import { getT } from "@/lib/i18n/server";
import { languageAlternates, localizedUrl, pageMetadata, siteUrl } from "@/lib/seo";
import { CREATOR_INSTAGRAM } from "@/components/brand";
import { ButtonLink } from "@/components/ui/button";
import { ExamPreview, MonitorPreview } from "@/components/public/product-preview";
import { Reveal } from "@/components/public/reveal";

export async function generateMetadata() {
  return pageMetadata("/", null, "public.seo.description");
}

function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-accent">{eyebrow}</div>
      <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[30px]">{title}</h2>
      {text && <p className="mt-3 text-[15px] leading-relaxed text-muted">{text}</p>}
    </div>
  );
}

export default async function Landing() {
  const { t, locale } = await getT();
  // Structured data for search engines (organization + the product as an educational web application).
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Organization", "@id": `${siteUrl()}/#org`, name: "DalaOqu", url: siteUrl(), logo: `${siteUrl()}/icon.png`, founder: { "@type": "Person", name: "Amir Yermayan" }, sameAs: [CREATOR_INSTAGRAM] },
      {
        "@type": "WebApplication",
        name: "DalaOqu",
        url: siteUrl(),
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web browser",
        inLanguage: ["ru", "kk", "en"],
        description: t("public.seo.description"),
        keywords: t("public.seo.keywords"),
        publisher: { "@id": `${siteUrl()}/#org` },
        audience: { "@type": "EducationalAudience", educationalRole: "teacher" },
      },
      { "@type": "WebSite", name: "DalaOqu", url: siteUrl(), inLanguage: locale },
    ],
  };
  const features = [
    { icon: FileCode2, k: "problems" },
    { icon: MonitorPlay, k: "rooms" },
    { icon: Timer, k: "timer" },
    { icon: ClipboardCheck, k: "judge" },
    { icon: ListChecks, k: "monitor" },
    { icon: BarChart3, k: "analytics" },
  ];
  const steps = ["create", "publish", "join", "solve", "results"];
  const security = [
    { icon: Lock, k: "isolation" },
    { icon: KeyRound, k: "keys" },
    { icon: ShieldCheck, k: "hidden" },
    { icon: Boxes, k: "tenants" },
  ];

  return (
    <div>
      {/* canonical + hreflang for the landing page (React hoists these into <head>) */}
      <link rel="canonical" href={localizedUrl("/", locale)} />
      {Object.entries(languageAlternates("/").languages).map(([l, href]) => (
        <link key={l} rel="alternate" hrefLang={l} href={href} />
      ))}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      {/* 2. Hero */}
      <section className="relative overflow-hidden border-b border-line">
        <div className="grid-paper pointer-events-none absolute inset-0 opacity-[0.35] [mask-image:linear-gradient(to_bottom,black,transparent_85%)]" aria-hidden />
        <div className="relative mx-auto max-w-[1160px] px-5 pb-16 pt-16 md:pt-24 lg:px-8">
          <Reveal>
            <div className="max-w-3xl">
              <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-line bg-card px-3 py-1 text-[12.5px] text-ink-2">
                <span className="size-1.5 rounded-full bg-accent" />
                {t("public.hero.eyebrow")}
              </div>
              <h1 className="text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] text-ink md:text-[58px]">{t("public.hero.title")}</h1>
              <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">{t("public.hero.text")}</p>
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href="/register" size="lg" icon={<ArrowRight className="size-4" />}>{t("public.hero.cta")}</ButtonLink>
                <ButtonLink href="/features" size="lg" variant="secondary">{t("public.hero.explore")}</ButtonLink>
              </div>
              <p className="mt-4 text-[13px] text-muted">
                {t("public.hero.studentHint")} <Link href="/join" className="font-medium text-ink underline-offset-2 hover:underline">{t("public.hero.studentLink")}</Link>
              </p>
            </div>
          </Reveal>
          {/* 3. Real product preview */}
          <Reveal delay={0.1}>
            <div className="mt-14">
              <ExamPreview />
              <p className="mt-3 text-center text-[12px] text-muted">{t("public.preview.caption")}</p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 4. Main features */}
      <section className="mx-auto max-w-[1160px] px-5 py-20 lg:px-8">
        <SectionHead eyebrow={t("public.features.eyebrow")} title={t("public.features.title")} text={t("public.features.text")} />
        <div className="mt-10 grid gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.k} className="bg-card p-6">
              <f.icon className="size-5 text-accent" strokeWidth={1.75} />
              <h3 className="mt-4 text-[15px] font-semibold">{t(`public.features.items.${f.k}.title`)}</h3>
              <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{t(`public.features.items.${f.k}.text`)}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 5. How examinations work */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto max-w-[1160px] px-5 py-20 lg:px-8">
          <SectionHead eyebrow={t("public.how.eyebrow")} title={t("public.how.title")} />
          <ol className="mt-10 grid gap-6 md:grid-cols-5">
            {steps.map((s, i) => (
              <li key={s} className="relative">
                <div className="flex items-center gap-3">
                  <span className="flex size-7 items-center justify-center rounded-full border border-line-strong font-mono text-[12.5px] text-ink">{i + 1}</span>
                  {i < steps.length - 1 && <span className="hidden h-px flex-1 bg-line md:block" />}
                </div>
                <h3 className="mt-4 text-[14.5px] font-semibold">{t(`public.how.steps.${s}.title`)}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{t(`public.how.steps.${s}.text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 6. Supported languages */}
      <section className="mx-auto max-w-[1160px] px-5 py-20 lg:px-8">
        <SectionHead eyebrow={t("public.languages.eyebrow")} title={t("public.languages.title")} text={t("public.languages.text")} />
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {(["CPP", "PYTHON"] as const).map((l) => (
            <div key={l} className="overflow-hidden rounded-xl border border-line bg-ide">
              <div className="flex items-center justify-between border-b border-ide-line bg-ide-2 px-4 py-2.5">
                <span className="flex items-center gap-2 text-[13px] font-medium text-white"><Code2 className="size-4 text-[#9fd3b4]" />{l === "CPP" ? "C++17 · g++" : "Python 3"}</span>
                <span className="text-[11.5px] text-[#8a958e]">{t("public.languages.starter")}</span>
              </div>
              <pre className="overflow-x-auto px-4 py-4 font-mono text-[12.5px] leading-[1.7] text-[#dfe5e0]">{STARTER_CODE[l]}</pre>
            </div>
          ))}
        </div>
      </section>

      {/* 7–8. Teacher and student workflow */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto grid max-w-[1160px] gap-14 px-5 py-20 lg:grid-cols-2 lg:px-8">
          <div>
            <SectionHead eyebrow={t("public.teacherFlow.eyebrow")} title={t("public.teacherFlow.title")} />
            <ul className="mt-8 space-y-4">
              {["bank", "build", "room", "monitor", "export"].map((k) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />
                  <div>
                    <div className="text-[14px] font-medium">{t(`public.teacherFlow.items.${k}.title`)}</div>
                    <div className="text-[13px] leading-relaxed text-muted">{t(`public.teacherFlow.items.${k}.text`)}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-8">
              <MonitorPreview />
            </div>
          </div>
          <div>
            <SectionHead eyebrow={t("public.studentFlow.eyebrow")} title={t("public.studentFlow.title")} />
            <ul className="mt-8 space-y-4">
              {["join", "wait", "code", "submit", "result"].map((k) => (
                <li key={k} className="flex gap-3">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-ink" />
                  <div>
                    <div className="text-[14px] font-medium">{t(`public.studentFlow.items.${k}.title`)}</div>
                    <div className="text-[13px] leading-relaxed text-muted">{t(`public.studentFlow.items.${k}.text`)}</div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-8 rounded-xl border border-line bg-bg p-6">
              <div className="text-[12.5px] text-muted">{t("public.studentFlow.resultLabel")}</div>
              <div className="mt-1 text-[36px] font-semibold tracking-[-0.03em] tnum">8 <span className="text-[18px] font-normal text-muted">/ 12</span></div>
              <p className="mt-3 text-[14px] leading-relaxed">{t("exam.result.message.average")}</p>
              <div className="mt-3 text-[11.5px] text-muted">{t("common.sampleData")}</div>
            </div>
          </div>
        </div>
      </section>

      {/* 9. Security */}
      <section className="mx-auto max-w-[1160px] px-5 py-20 lg:px-8">
        <SectionHead eyebrow={t("public.security.eyebrow")} title={t("public.security.title")} text={t("public.security.text")} />
        <div className="mt-10 grid gap-5 sm:grid-cols-2">
          {security.map((s) => (
            <div key={s.k} className="flex gap-4 rounded-xl border border-line bg-card p-5">
              <s.icon className="mt-0.5 size-5 shrink-0 text-accent" strokeWidth={1.75} />
              <div>
                <h3 className="text-[14.5px] font-semibold">{t(`public.security.items.${s.k}.title`)}</h3>
                <p className="mt-1 text-[13px] leading-relaxed text-muted">{t(`public.security.items.${s.k}.text`)}</p>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-5 text-[12.5px] text-muted">{t("public.security.note")}</p>
      </section>

      {/* 10. AI task generation */}
      <section className="border-y border-line bg-card">
        <div className="mx-auto grid max-w-[1160px] items-center gap-12 px-5 py-20 lg:grid-cols-[1fr_1fr] lg:px-8">
          <SectionHead eyebrow={t("public.ai.eyebrow")} title={t("public.ai.title")} text={t("public.ai.text")} />
          <ol className="space-y-2.5">
            {["generate", "review", "test", "approve"].map((k, i) => (
              <li key={k} className="flex items-start gap-3 rounded-lg border border-line bg-bg px-4 py-3">
                <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-card font-mono text-[12px] text-ink-2 ring-1 ring-line">{i + 1}</span>
                <div>
                  <div className="flex items-center gap-2 text-[14px] font-medium">
                    {k === "generate" && <Sparkles className="size-4 text-accent" />}
                    {t(`public.ai.steps.${k}.title`)}
                  </div>
                  <div className="text-[13px] text-muted">{t(`public.ai.steps.${k}.text`)}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* 11. Final call to action */}
      <section className="mx-auto max-w-[1160px] px-5 py-20 lg:px-8">
        <div className="rounded-2xl bg-ink px-8 py-12 text-white md:px-12">
          <h2 className="max-w-2xl text-[28px] font-semibold leading-tight tracking-[-0.02em] md:text-[34px]">{t("public.cta.title")}</h2>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-white/70">{t("public.cta.text")}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink href="/register" size="lg" className="bg-white text-ink hover:bg-white/90 border-white" icon={<Users className="size-4" />}>{t("public.cta.teacher")}</ButtonLink>
            <ButtonLink href="/join" size="lg" variant="dark" className="border border-white/25">{t("public.cta.student")}</ButtonLink>
          </div>
        </div>
      </section>
    </div>
  );
}
