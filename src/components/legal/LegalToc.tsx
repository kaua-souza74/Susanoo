"use client";

import { useEffect, useState } from "react";

export type TocItem = { id: string; label: string };

function Links({ items, active }: { items: TocItem[]; active: string }) {
  return (
    <ol className="space-y-0.5">
      {items.map(({ id, label }, index) => (
        <li key={id}>
          <a
            href={`#${id}`}
            aria-current={active === id ? "location" : undefined}
            className="flex gap-3 rounded-lg px-3 py-2 text-sm leading-snug text-foreground/65 transition-colors duration-150 hover:text-foreground focus-visible:outline-2 focus-visible:outline-accent aria-[current=location]:bg-foreground/[0.07] aria-[current=location]:font-medium aria-[current=location]:text-foreground"
          >
            <span className="w-4 shrink-0 tabular-nums">{index + 1}</span>
            {label}
          </a>
        </li>
      ))}
    </ol>
  );
}

/** Índice do documento: fixo ao lado no computador, recolhido no celular. */
export function LegalToc({ items }: { items: TocItem[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    for (const { id } of items) {
      const section = document.getElementById(id);
      if (section) observer.observe(section);
    }
    return () => observer.disconnect();
  }, [items]);

  return (
    <>
      <details className="rounded-2xl border border-surface-border p-2 lg:hidden">
        <summary className="cursor-pointer px-3 py-2 text-base font-medium">Neste documento</summary>
        <nav aria-label="Índice do documento"><Links items={items} active={active} /></nav>
      </details>
      <nav aria-label="Índice do documento" className="sticky top-24 hidden lg:block"><Links items={items} active={active} /></nav>
    </>
  );
}
