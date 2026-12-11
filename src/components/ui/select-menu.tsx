"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown, Search } from "lucide-react";

export type SelectOption = { value: string; label: string; hint?: string };

const normalize = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Dropdown estilizado no tema do site (substitui o <select> nativo). */
export function SelectMenu({ value, onChange, options, placeholder = "Selecione", searchable, className = "", triggerClassName, disabled = false, required = false, id, ariaLabel }: {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  /** Busca no topo; por padrão liga sozinha quando há mais de 8 opções. */
  searchable?: boolean;
  className?: string;
  /** Substitui o tamanho/forma do botão (borda e cores do tema continuam). */
  triggerClassName?: string;
  disabled?: boolean;
  /** Bloqueia o envio do formulário enquanto nada for escolhido. */
  required?: boolean;
  id?: string;
  ariaLabel?: string;
}) {
  const showSearch = searchable ?? options.length > 8;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value);
  const filtered = query ? options.filter((o) => normalize(`${o.label} ${o.hint ?? ""}`).includes(normalize(query))) : options;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView({ block: "center" }));
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); setQuery(""); };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {required ? <input tabIndex={-1} aria-hidden="true" required value={value} onChange={() => {}} className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0" /> : null}
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={`flex w-full items-center justify-between gap-2 border bg-background text-foreground transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${triggerClassName ?? "h-9 rounded-lg px-3 text-sm"} ${open ? "border-foreground/40 ring-4 ring-foreground/[0.04]" : "border-surface-border hover:border-foreground/20"}`}
      >
        <span className={`truncate ${selected ? "text-foreground" : "text-foreground/40"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-foreground/50 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -2, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: "top" }}
            className="absolute left-0 top-full z-50 mt-1.5 w-full min-w-56 overflow-hidden rounded-xl border border-surface-border bg-surface p-1.5 shadow-[0_16px_40px_-12px_rgba(0,0,0,0.5)]"
          >
            {showSearch ? (
              <div className="relative mb-1.5">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-foreground/40" />
                <input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar..." className="h-8 w-full rounded-lg bg-background pl-8 pr-2 text-xs text-foreground outline-none ring-1 ring-surface-border placeholder:text-foreground/40 focus:ring-foreground/30" />
              </div>
            ) : null}
            <div ref={listRef} role="listbox" className="custom-scrollbar max-h-60 space-y-0.5 overflow-y-auto">
              {filtered.length ? filtered.map((o) => {
                const active = o.value === value;
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => { onChange(o.value); setOpen(false); }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${active ? "bg-accent/10 font-medium text-accent" : "text-foreground/75 hover:bg-foreground/5 hover:text-foreground"}`}
                  >
                    <span className="truncate">{o.label}</span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {o.hint ? <span className="text-[11px] text-foreground/40">{o.hint}</span> : null}
                      {active ? <Check className="h-3.5 w-3.5" /> : null}
                    </span>
                  </button>
                );
              }) : <p className="px-2 py-4 text-center text-xs text-foreground/50">Nada encontrado</p>}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
