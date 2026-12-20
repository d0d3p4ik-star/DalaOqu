"use client";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { LogOut, Menu, Settings2, X, type LucideIcon } from "lucide-react";
import { Wordmark, Attribution } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { useT } from "@/lib/i18n/client";
import { api } from "@/lib/client/api";
import { cx } from "@/lib/format";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}
export interface NavSection {
  title?: string;
  items: NavItem[];
}
export interface ShellUser {
  fullName: string;
  email: string;
  role: string;
  schoolName?: string | null;
  schoolStatus?: string | null;
}

function isActive(pathname: string, item: NavItem) {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

/** The logo leads to the signed-in user's main page. */
const homeHref = (role: string) => (role === "SUPER_ADMIN" ? "/admin" : role === "TEACHER" ? "/teacher" : "/student");

function Sidebar({ areaLabel, sections, user, onNavigate }: { areaLabel: string; sections: NavSection[]; user: ShellUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useT();
  // choose the most specific active item so nested routes highlight one entry only
  const all = sections.flatMap((s) => s.items);
  const active = all.filter((i) => isActive(pathname, i)).sort((a, b) => b.href.length - a.href.length)[0];

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-4">
        <Wordmark size="md" href={homeHref(user.role)} />
        <div className="mt-1.5 text-[11.5px] font-medium uppercase tracking-[0.07em] text-muted">{areaLabel}</div>
      </div>
      {user.schoolName && (
        <div className="mx-3 mb-3 rounded-md border border-line bg-card px-3 py-2">
          <div className="truncate text-[12.5px] font-medium text-ink">{user.schoolName}</div>
          {user.schoolStatus && user.schoolStatus !== "ACTIVE" && (
            <div className="mt-0.5 text-[11.5px] text-warning">{t(`status.${user.schoolStatus}`)}</div>
          )}
        </div>
      )}
      <nav className="flex-1 overflow-y-auto px-2.5 pb-4">
        {sections.map((section, si) => (
          <div key={si} className="mb-4">
            {section.title && <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-[0.07em] text-muted/80">{section.title}</div>}
            <ul className="space-y-px">
              {section.items.map((item) => {
                const on = active?.href === item.href;
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      className={cx(
                        "group relative flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] transition-colors",
                        on ? "bg-card text-ink shadow-[0_0_0_1px_var(--color-line)]" : "text-ink-2 hover:bg-subtle hover:text-ink",
                      )}
                    >
                      <Icon className={cx("size-[15px] shrink-0", on ? "text-accent" : "text-muted group-hover:text-ink-2")} strokeWidth={1.8} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line px-3 py-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-medium text-ink">{user.fullName}</div>
            <div className="truncate text-[11.5px] text-muted">{user.email}</div>
          </div>
          <div className="flex shrink-0 gap-0.5">
            <Link href="/account" onClick={onNavigate} className="rounded-md p-1.5 text-muted hover:bg-subtle hover:text-ink" title={t("nav.account")} aria-label={t("nav.account")}>
              <Settings2 className="size-4" />
            </Link>
            <button
              className="rounded-md p-1.5 text-muted hover:bg-subtle hover:text-ink"
              title={t("nav.logout")}
              aria-label={t("nav.logout")}
              onClick={async () => {
                await api("auth/logout", { method: "POST", body: {} }).catch(() => {});
                router.push("/login");
                router.refresh();
              }}
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
        <LocaleSwitch />
        <Attribution className="!text-[11px]" />
      </div>
    </div>
  );
}

export function AppShell({
  areaLabel,
  sections,
  user,
  children,
  banner,
}: {
  areaLabel: string;
  sections: NavSection[];
  user: ShellUser;
  children: React.ReactNode;
  banner?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[236px_1fr]">
      <aside className="sticky top-0 hidden h-screen border-r border-line lg:block">
        <Sidebar areaLabel={areaLabel} sections={sections} user={user} />
      </aside>
      <div className="flex items-center justify-between border-b border-line px-4 py-3 lg:hidden">
        <Wordmark size="sm" href={homeHref(user.role)} />
        <button onClick={() => setOpen(true)} className="rounded-md p-1.5 hover:bg-subtle" aria-label="Menu">
          <Menu className="size-5" />
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-ink/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 w-[260px] border-r border-line bg-bg"
              initial={{ x: -270 }}
              animate={{ x: 0 }}
              exit={{ x: -270 }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            >
              <button onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-md p-1 hover:bg-subtle" aria-label="Close">
                <X className="size-4" />
              </button>
              <Sidebar areaLabel={areaLabel} sections={sections} user={user} onNavigate={() => setOpen(false)} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
      <main className="min-w-0">
        {banner}
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="mx-auto w-full max-w-[1280px] px-5 py-7 lg:px-9"
        >
          {children}
        </motion.div>
      </main>
    </div>
  );
}
