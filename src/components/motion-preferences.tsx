"use client";

import { MotionConfig } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

/**
 * Modos de desempenho (substituem o antigo "Reduzir animações"):
 * - full: tudo ligado.
 * - balanced: mantém transições curtas, desliga o que pesa (fundos WebGL, desfoques, loops infinitos).
 * - performance: desliga animações, transições e efeitos visuais em todo o site.
 */
export type PerformanceMode = "full" | "balanced" | "performance";
export const PERFORMANCE_MODES: { value: PerformanceMode; label: string; desc: string }[] = [
  { value: "full", label: "Completo", desc: "Todas as animações, fundos animados e efeitos." },
  { value: "balanced", label: "Equilibrado", desc: "Transições leves, sem fundos animados nem desfoques." },
  { value: "performance", label: "Desempenho", desc: "Sem animações nem efeitos. Ideal para computadores e celulares mais simples." },
];

const STORAGE_KEY = "susanoo-performance-mode";
const LEGACY_KEY = "susanoo-reduce-motion";

type MotionPreferences = {
  mode: PerformanceMode;
  setMode: (mode: PerformanceMode) => void;
  /** Sem animação nenhuma (modo Desempenho). */
  reduceMotion: boolean;
  /** Sem efeitos pesados (Equilibrado ou Desempenho). */
  lite: boolean;
  /** Compatibilidade com quem ainda usa o liga/desliga antigo. */
  setReduceMotion: (value: boolean) => void;
};

const MotionPreferencesContext = createContext<MotionPreferences>({
  mode: "performance", setMode: () => {}, reduceMotion: true, lite: true, setReduceMotion: () => {},
});

const isMode = (v: unknown): v is PerformanceMode => v === "full" || v === "balanced" || v === "performance";

export function MotionPreferencesProvider({ children }: { children: React.ReactNode }) {
  // Começa leve até ler a preferência, para não piscar animações em quem escolheu Desempenho.
  const [mode, setModeState] = useState<PerformanceMode>("performance");
  const explicit = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stored: string | null = null;
    let legacy: string | null = null;
    try { stored = localStorage.getItem(STORAGE_KEY); legacy = localStorage.getItem(LEGACY_KEY); } catch { /* sem storage: segue o sistema */ }

    let initial: PerformanceMode;
    if (isMode(stored)) { explicit.current = true; initial = stored; }
    else if (legacy === "true" || legacy === "false") { explicit.current = true; initial = legacy === "true" ? "performance" : "full"; }
    else { explicit.current = false; initial = media.matches ? "performance" : "full"; }
    queueMicrotask(() => setModeState(initial));

    const sync = (e: MediaQueryListEvent) => { if (!explicit.current) setModeState(e.matches ? "performance" : "full"); };
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.perf = mode;
    root.dataset.reduceMotion = String(mode === "performance");
  }, [mode]);

  const setMode = useCallback((next: PerformanceMode) => {
    explicit.current = true;
    setModeState(next);
    try { localStorage.setItem(STORAGE_KEY, next); localStorage.removeItem(LEGACY_KEY); } catch { /* vale só nesta sessão */ }
  }, []);

  const setReduceMotion = useCallback((value: boolean) => setMode(value ? "performance" : "full"), [setMode]);
  const reduceMotion = mode === "performance";

  return (
    <MotionPreferencesContext.Provider value={{ mode, setMode, reduceMotion, lite: mode !== "full", setReduceMotion }}>
      <MotionConfig reducedMotion={reduceMotion ? "always" : "never"}>{children}</MotionConfig>
    </MotionPreferencesContext.Provider>
  );
}

export function useMotionPreferences() {
  return useContext(MotionPreferencesContext);
}

/** Seletor dos três modos, usado nas Configurações do app e do admin. */
export function PerformanceModePicker() {
  const { mode, setMode } = useMotionPreferences();
  return (
    <div role="radiogroup" aria-label="Modo de desempenho" className="grid gap-2 sm:grid-cols-3">
      {PERFORMANCE_MODES.map((m) => {
        const active = mode === m.value;
        return (
          <button
            key={m.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setMode(m.value)}
            className={`rounded-xl border p-3.5 text-left transition-colors ${active ? "border-accent bg-accent/[0.06]" : "border-surface-border hover:border-foreground/25"}`}
          >
            <span className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-foreground">{m.label}</span>
              <span className={`flex h-4 w-4 items-center justify-center rounded-full border ${active ? "border-accent" : "border-foreground/30"}`}>
                {active && <span className="h-2 w-2 rounded-full bg-accent" />}
              </span>
            </span>
            <span className="mt-1 block text-xs leading-relaxed text-foreground/60">{m.desc}</span>
          </button>
        );
      })}
    </div>
  );
}
