"use client";

import { Gauge, Moon, Sun } from "lucide-react";
import { PerformanceModePicker, useMotionPreferences, PERFORMANCE_MODES } from "@/components/motion-preferences";
import { useTheme } from "@/components/theme-provider";

export default function AdminSettings() {
  const { theme, toggleTheme } = useTheme();
  const { mode } = useMotionPreferences();
  const current = PERFORMANCE_MODES.find((m) => m.value === mode);

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto bg-background text-foreground">
      <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-8 sm:px-8">
        <h1 className="text-3xl font-semibold tracking-[-0.03em]">Configurações</h1>
        <p className="mt-1 text-sm text-foreground/60">Preferências deste navegador para o painel administrativo. Elas valem também para o resto do site.</p>

        <section className="mt-8 rounded-2xl border border-surface-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.06]"><Gauge className="h-4 w-4" /></span>
            <div>
              <h2 className="text-base font-medium">Desempenho</h2>
              <p className="mt-0.5 text-sm text-foreground/60">
                O painel tem gráficos animados, fundos e efeitos. Se estiver travando, escolha um modo mais leve.
              </p>
            </div>
          </div>
          <div className="mt-5"><PerformanceModePicker /></div>
          <ul className="mt-5 space-y-1.5 rounded-xl bg-foreground/[0.03] p-4 text-xs leading-relaxed text-foreground/65">
            <li><strong className="font-medium text-foreground/85">Completo:</strong> tudo ligado, incluindo o fundo animado em WebGL e o mapa da plataforma em movimento.</li>
            <li><strong className="font-medium text-foreground/85">Equilibrado:</strong> desliga fundos animados, desfoques e efeitos em loop; mantém transições curtas.</li>
            <li><strong className="font-medium text-foreground/85">Desempenho:</strong> sem nenhuma animação, transição ou efeito. Os números aparecem direto.</li>
          </ul>
          <p className="mt-3 text-xs text-foreground/50">Modo atual: {current?.label}. A escolha fica salva neste navegador.</p>
        </section>

        <section className="mt-4 flex items-center justify-between gap-4 rounded-2xl border border-surface-border bg-surface p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.06]">{theme === "dark" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}</span>
            <div>
              <h2 className="text-base font-medium">Tema</h2>
              <p className="mt-0.5 text-sm text-foreground/60">{theme === "dark" ? "Escuro" : "Claro"}</p>
            </div>
          </div>
          <button type="button" onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })} className="rounded-lg border border-surface-border px-3.5 py-2 text-sm hover:bg-foreground/[0.05]">
            Usar tema {theme === "dark" ? "claro" : "escuro"}
          </button>
        </section>
      </div>
    </div>
  );
}
