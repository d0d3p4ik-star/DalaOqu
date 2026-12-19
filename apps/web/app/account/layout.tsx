import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Wordmark, Attribution } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { getSessionUser } from "@/lib/server/session";
import { getT } from "@/lib/i18n/server";

const HOME = { SUPER_ADMIN: "/admin", TEACHER: "/teacher", STUDENT: "/student" } as const;

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/account");
  if (user.status !== "ACTIVE") redirect("/login");
  const { t } = await getT();
  return (
    <div className="min-h-screen">
      <header className="border-b border-line">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-5">
          <Wordmark href={null} size="sm" />
          <div className="flex items-center gap-3">
            {!user.mustChangePassword && (
              <Link href={HOME[user.role]} className="inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
                <ArrowLeft className="size-3.5" /> {t("auth.account.backToApp")}
              </Link>
            )}
            <LocaleSwitch />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10">{children}</main>
      <footer className="mx-auto max-w-3xl px-5 pb-8">
        <Attribution />
      </footer>
    </div>
  );
}
