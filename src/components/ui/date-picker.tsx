"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];

export const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const fromIsoDate = (value: string) => {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d);
};

type DatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  /** Earliest selectable date, ISO yyyy-mm-dd. */
  min?: string;
  placeholder?: string;
  placement?: "top" | "bottom";
};

export function DatePicker({ value, onChange, min, placeholder = "Escolher data", placement = "top" }: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const minDate = min ? fromIsoDate(min) : null;
  const initial = value ? fromIsoDate(value) : minDate ?? new Date();
  const [view, setView] = useState(() => new Date(initial.getFullYear(), initial.getMonth(), 1));
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const base = value ? fromIsoDate(value) : minDate ?? new Date();
    setView(new Date(base.getFullYear(), base.getMonth(), 1));
    const onDown = (event: PointerEvent) => { if (!rootRef.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const days = useMemo(() => {
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const count = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
    const cells: (Date | null)[] = Array.from({ length: first.getDay() }, () => null);
    for (let d = 1; d <= count; d++) cells.push(new Date(view.getFullYear(), view.getMonth(), d));
    return cells;
  }, [view]);

  const todayIso = toIsoDate(new Date());
  const canGoBack = !minDate || view > new Date(minDate.getFullYear(), minDate.getMonth(), 1);
  const monthLabel = view.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  const display = value ? fromIsoDate(value).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : placeholder;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={`flex h-12 w-full items-center gap-2.5 rounded-2xl border bg-background px-4 text-sm font-semibold shadow-sm transition-all ${open ? "border-accent ring-4 ring-accent/5" : "border-surface-border hover:border-foreground/20"}`}
      >
        <CalendarDays className="h-4 w-4 shrink-0 text-foreground/50" />
        <span className={`flex-1 truncate text-left ${value ? "text-foreground" : "text-foreground/50"}`}>{display}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-foreground/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <AnimatePresence>
        {open ? (
          <motion.div
            role="dialog"
            aria-label="Escolher data"
            initial={{ opacity: 0, y: placement === "top" ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className={`absolute left-0 z-50 w-72 rounded-2xl border border-surface-border bg-surface p-3 shadow-2xl ${placement === "top" ? "bottom-full mb-2" : "top-full mt-2"}`}
          >
            <div className="mb-2 flex items-center justify-between">
              <button type="button" disabled={!canGoBack} onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))} aria-label="Mês anterior" className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/60 hover:bg-foreground/5 hover:text-foreground disabled:pointer-events-none disabled:opacity-30"><ChevronLeft className="h-4 w-4" /></button>
              <span className="text-sm font-bold capitalize text-foreground">{monthLabel}</span>
              <button type="button" onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))} aria-label="Próximo mês" className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/60 hover:bg-foreground/5 hover:text-foreground"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((day, i) => <span key={i} className="py-1 text-[10px] font-bold text-foreground/40">{day}</span>)}
              {days.map((day, i) => {
                if (!day) return <span key={`empty-${i}`} />;
                const iso = toIsoDate(day);
                const disabled = Boolean(min && iso < min);
                const selected = iso === value;
                const today = iso === todayIso;
                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    aria-label={day.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" })}
                    onClick={() => { onChange(iso); setOpen(false); }}
                    className={`relative flex h-9 items-center justify-center rounded-lg text-xs font-semibold tabular-nums transition-colors ${
                      selected
                        ? "bg-accent text-white"
                        : disabled
                        ? "cursor-not-allowed text-foreground/20 line-through decoration-foreground/15"
                        : "text-foreground/80 hover:bg-foreground/8 hover:text-foreground"
                    } ${today && !selected ? "ring-1 ring-inset ring-foreground/20" : ""}`}
                  >
                    {day.getDate()}
                  </button>
                );
              })}
            </div>
            {min ? <p className="mt-2 border-t border-surface-border pt-2 text-[11px] text-foreground/50">Prazo mínimo de 7 dias a partir de hoje.</p> : null}
            {value ? <button type="button" onClick={() => { onChange(""); setOpen(false); }} className="mt-1 w-full rounded-lg py-1.5 text-[11px] font-bold text-foreground/50 hover:bg-foreground/5 hover:text-foreground">Limpar</button> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
