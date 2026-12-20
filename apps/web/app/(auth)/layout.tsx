import { Wordmark, BrandSymbol, AttributionText } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { getT } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const { t } = await getT();
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,0.85fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Wordmark />
          <LocaleSwitch />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
        <div className="text-[12px] text-muted lg:hidden"><AttributionText /></div>
      </div>
      <aside className="relative hidden flex-col justify-between overflow-hidden border-l border-line bg-card px-12 py-12 lg:flex">
        <div className="grid-paper pointer-events-none absolute inset-0 opacity-[0.45] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
        <div className="relative">
          <div className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">{t("auth.aside.eyebrow")}</div>
          <p className="mt-4 max-w-md text-[26px] font-semibold leading-[1.2] tracking-[-0.02em] text-ink">{t("auth.aside.title")}</p>
          <p className="mt-4 max-w-md text-[14px] leading-relaxed text-muted">{t("auth.aside.text")}</p>
          <div className="mt-10 max-w-md overflow-hidden rounded-lg border border-line bg-ide font-mono text-[12.5px] leading-6 text-[#c9d1cb]">
            <div className="flex items-center justify-between border-b border-ide-line px-4 py-2 text-[11.5px] text-[#8a948d]">
              <span>solution.py</span>
              <span className="rounded bg-[#1f3a2d] px-1.5 text-[#7fd1a5]">AC · 3/3</span>
            </div>
            <pre className="px-4 py-3">
              <span className="text-[#7fb9d1]">def</span> <span className="text-[#e6d38f]">main</span>():{"\n"}
              {"    "}n = <span className="text-[#7fb9d1]">int</span>(input()){"\n"}
              {"    "}print(<span className="text-[#7fb9d1]">sum</span>(<span className="text-[#7fb9d1]">range</span>(n + <span className="text-[#d7a27a]">1</span>))){"\n"}
            </pre>
          </div>
        </div>
        <div className="relative flex items-end justify-between gap-6">
          <div className="text-[12.5px] text-muted"><AttributionText /></div>
          <BrandSymbol size={26} />
        </div>
      </aside>
    </div>
  );
}
