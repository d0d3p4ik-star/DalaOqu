import Link from "next/link";
import { getT } from "@/lib/i18n/server";
import { getSessionUser } from "@/lib/server/session";
import { homeFor } from "@/lib/server/users";
import { Wordmark, DalaAiLogo, AttributionText } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { ButtonLink } from "@/components/ui/button";

export default async function PublicLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getT();
  const user = await getSessionUser();
  const nav = [
    { href: "/features", label: t("public.nav.features") },
    { href: "/how-it-works", label: t("public.nav.howItWorks") },
    { href: "/about", label: t("public.nav.about") },
  ];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/90 backdrop-blur-[2px]">
        <div className="mx-auto flex h-14 max-w-[1160px] items-center justify-between gap-6 px-5 lg:px-8">
          <div className="flex items-center gap-8">
            <Wordmark />
            <nav className="hidden items-center gap-6 md:flex" aria-label={t("public.nav.label")}>
              {nav.map((n) => (
                <Link key={n.href} href={n.href} className="text-[13.5px] text-ink-2 transition-colors hover:text-ink">
                  {n.label}
                </Link>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-2">
            <LocaleSwitch className="hidden sm:inline-flex" />
            <ButtonLink href="/join" variant="ghost" size="sm" className="hidden sm:inline-flex">{t("public.nav.join")}</ButtonLink>
            {user ? (
              <ButtonLink href={homeFor(user.role)} size="sm">{t("public.nav.dashboard")}</ButtonLink>
            ) : (
              <ButtonLink href="/login" size="sm" variant="secondary">{t("public.nav.login")}</ButtonLink>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line bg-card">
        <div className="mx-auto grid max-w-[1160px] gap-10 px-5 py-12 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8">
          <div>
            <Wordmark />
            <p className="mt-3 max-w-sm text-[13px] leading-relaxed text-muted">{t("public.footer.tagline")}</p>
            <div className="mt-6 flex items-center gap-3">
              <DalaAiLogo height={26} />
            </div>
            <p className="mt-3 text-[12.5px] text-muted"><AttributionText /></p>
          </div>
          <div>
            <div className="mb-3 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{t("public.footer.product")}</div>
            <ul className="space-y-2 text-[13.5px]">
              {nav.map((n) => (
                <li key={n.href}><Link className="text-ink-2 hover:text-ink" href={n.href}>{n.label}</Link></li>
              ))}
              <li><Link className="text-ink-2 hover:text-ink" href="/join">{t("public.nav.join")}</Link></li>
            </ul>
          </div>
          <div>
            <div className="mb-3 text-[12px] font-medium uppercase tracking-[0.06em] text-muted">{t("public.footer.legal")}</div>
            <ul className="space-y-2 text-[13.5px]">
              <li><Link className="text-ink-2 hover:text-ink" href="/privacy">{t("public.footer.privacy")}</Link></li>
              <li><Link className="text-ink-2 hover:text-ink" href="/terms">{t("public.footer.terms")}</Link></li>
              <li><Link className="text-ink-2 hover:text-ink" href="/register">{t("public.footer.teacherSignup")}</Link></li>
            </ul>
            <LocaleSwitch className="mt-5 sm:hidden" />
          </div>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-[1160px] flex-wrap items-center justify-between gap-2 px-5 py-4 text-[12px] text-muted lg:px-8">
            <span>© {new Date().getFullYear()} DalaOqu</span>
            <span><AttributionText /></span>
          </div>
        </div>
      </footer>
    </div>
  );
}
