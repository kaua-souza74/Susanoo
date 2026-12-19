"use client";

import { useId, useState } from "react";
import { Plus } from "lucide-react";

export function Accordion({ items }: { items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  return (
    <div className="divide-y divide-surface-border border-y border-surface-border">
      {items.map((item, index) => {
        const isOpen = open === item.q;
        return (
          <div key={item.q}>
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`${id}-${index}`}
                onClick={() => setOpen(isOpen ? null : item.q)}
                className="flex w-full cursor-pointer items-center justify-between gap-6 py-5 text-left text-lg font-medium focus-visible:outline-2 focus-visible:outline-accent md:py-6 md:text-xl"
              >
                {item.q}
                <Plus className={`h-5 w-5 shrink-0 transition-transform duration-200 ${isOpen ? "rotate-45" : ""}`} aria-hidden="true" />
              </button>
            </h3>
            <div id={`${id}-${index}`} inert={!isOpen} className={`grid transition-[grid-template-rows] duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
              <div className="overflow-hidden"><p className="max-w-[65ch] pb-6 leading-relaxed text-foreground/70">{item.a}</p></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
