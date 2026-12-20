"use client";

import { useId, useState } from "react";
import { ChevronDown, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { StoredSummary, SummaryTarget } from "@/lib/ai-summary/types";

const LISTS = [
  ["pedidos", "O que o cliente quer"],
  ["decisoes", "Já combinado"],
  ["duvidas", "Perguntar ao cliente"],
  ["referencias", "Referências"],
] as const;

/** Resumo de IA de um projeto ou pedido. No painel usa o cookie de admin; com `asDeveloper`, a sessão da pessoa. */
export function AiSummaryCard({ target, asDeveloper = false }: { target: SummaryTarget; asDeveloper?: boolean }) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState<"load" | "generate" | null>(null);
  const [summary, setSummary] = useState<StoredSummary | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const call = async (method: "GET" | "POST") => {
    setBusy(method === "GET" ? "load" : "generate");
    setError(null);
    setNotice(null);
    try {
      const headers: Record<string, string> = {};
      if (asDeveloper) {
        const { data: { session } } = await supabase.auth.getSession();
        if (!session) throw new Error("Sua sessão expirou. Entre de novo.");
        headers.Authorization = `Bearer ${session.access_token}`;
      }
      if (method === "POST") headers["Content-Type"] = "application/json";
      const response = await fetch(method === "GET" ? `/api/ai-summary?${new URLSearchParams(target)}` : "/api/ai-summary", {
        method, headers, cache: "no-store", ...(method === "POST" ? { body: JSON.stringify(target) } : {}),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error || "Não foi possível concluir o resumo.");
      setSummary(result.summary);
      if (method === "GET") { setEnabled(result.enabled); setLoaded(true); }
      if (result.unchanged) setNotice("Nada mudou desde o último resumo.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível concluir o resumo.");
    } finally {
      setBusy(null);
    }
  };

  const toggle = () => {
    setOpen(!open);
    if (!open && !loaded && !busy) void call("GET");
  };

  return (
    <section className="rounded-2xl border border-surface-border bg-background">
      <button type="button" onClick={toggle} aria-expanded={open} aria-controls={panelId} className="flex w-full items-center gap-2 rounded-2xl px-4 py-3 text-left text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" /> Resumo de IA
        <ChevronDown className={`ml-auto h-4 w-4 text-foreground/50 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div id={panelId} className="space-y-4 border-t border-surface-border px-4 py-4" aria-busy={busy !== null}>
          {busy === "load" && <p role="status" className="text-sm text-foreground/60">Carregando…</p>}
          {summary && (
            <>
              <p className="text-sm leading-relaxed text-foreground/85">{summary.content.objetivo}</p>
              {LISTS.map(([key, title]) => summary.content[key].length > 0 && (
                <div key={key}>
                  <h3 className="text-xs font-semibold text-foreground/55">{title}</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground/80 marker:text-foreground/35">
                    {summary.content[key].map((item, index) => <li key={index} className="break-words">{item}</li>)}
                  </ul>
                </div>
              ))}
            </>
          )}
          {loaded && !summary && <p className="text-sm text-foreground/60">{enabled ? "Junta o briefing, as conversas e as marcações em um resumo do que o cliente quer." : "O resumo de IA ainda não foi ativado."}</p>}
          {error && <p role="alert" className="text-sm text-red-500">{error}</p>}
          {notice && <p role="status" className="text-sm text-foreground/60">{notice}</p>}
          {!loaded && error && <button type="button" onClick={() => void call("GET")} className="text-sm font-medium underline">Tentar de novo</button>}
          {loaded && enabled && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button type="button" onClick={() => void call("POST")} disabled={busy !== null} className="inline-flex h-9 items-center gap-2 rounded-lg bg-foreground px-3.5 text-[13px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-50">
                {busy === "generate" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : summary ? <RefreshCw className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
                {busy === "generate" ? "Lendo o projeto…" : summary ? "Atualizar resumo" : "Gerar resumo"}
              </button>
              {summary && <p className="text-xs text-foreground/50">Feito por IA em {new Date(summary.updated_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. Confira no chat antes de decidir.</p>}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
