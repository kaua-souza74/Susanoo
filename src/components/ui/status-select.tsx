"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";

export type StatusOption = { value: string; label: string; tone?: "neutral" | "progress" | "success" | "danger" };

const DOT: Record<NonNullable<StatusOption["tone"]>, string> = {
  neutral: "bg-foreground/35",
  progress: "bg-accent",
  success: "bg-emerald-500",
  danger: "bg-red-500",
};

/** Lista de status com o estilo do app (o <select> nativo não aceita CSS). */
export function StatusSelect({ value, options, onChange, disabled, label, full }: { value: string; options: StatusOption[]; onChange: (v: string) => void; disabled?: boolean; label: string; full?: boolean }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value) ?? options[0]!;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const pick = (v: string) => { setOpen(false); if (v !== value) onChange(v); };
  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ")) { e.preventDefault(); setActive(Math.max(options.indexOf(current), 0)); setOpen(true); return; }
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); pick(options[active]!.value); }
  };

  return (
    <div ref={box} className="relative" onKeyDown={onKey}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current.label}`}
        disabled={disabled}
        onClick={() => { setActive(Math.max(options.indexOf(current), 0)); setOpen((o) => !o); }}
        className={`${full ? "flex w-full" : "inline-flex"} h-9 items-center gap-2 rounded-lg border bg-background pl-3 pr-2.5 text-[13px] font-medium transition-colors disabled:opacity-60 ${open ? "border-accent ring-2 ring-accent/20" : "border-surface-border hover:border-foreground/25"}`}
      >
        <span className={`h-2 w-2 rounded-full ${DOT[current.tone ?? "neutral"]}`} />
        <span className={full ? "flex-1 text-left" : ""}>{current.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-foreground/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label={label}
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            className={`absolute right-0 top-full z-30 mt-1.5 min-w-[13rem] ${full ? "left-0" : ""} origin-top-right overflow-hidden rounded-xl border border-surface-border bg-surface p-1 shadow-xl`}
          >
            {options.map((o, i) => {
              const selected = o.value === value;
              return (
                <li key={o.value} role="option" aria-selected={selected}>
                  <button
                    type="button"
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(o.value)}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${i === active ? "bg-foreground/[0.07]" : ""} ${selected ? "font-medium text-foreground" : "text-foreground/75"}`}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[o.tone ?? "neutral"]}`} />
                    <span className="flex-1">{o.label}</span>
                    {selected && <Check className="h-3.5 w-3.5 text-accent" />}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
