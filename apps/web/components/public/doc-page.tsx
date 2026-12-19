/** Simple long-form page layout for public content (server component). */
export function DocPage({ eyebrow, title, intro, children }: { eyebrow?: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-[860px] px-5 pb-24 pt-14 lg:px-8">
      {eyebrow && <div className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-accent">{eyebrow}</div>}
      <h1 className="text-[34px] font-semibold leading-tight tracking-[-0.025em]">{title}</h1>
      {intro && <p className="mt-4 text-[16px] leading-relaxed text-ink-2">{intro}</p>}
      <div className="mt-10 space-y-10">{children}</div>
    </div>
  );
}

export function DocSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 text-[18px] font-semibold tracking-[-0.01em]">{title}</h2>
      <div className="space-y-3 text-[14.5px] leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

export function DocList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((it, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-[9px] size-1.5 shrink-0 rounded-full bg-accent" />
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}
