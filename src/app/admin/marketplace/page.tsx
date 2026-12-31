"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, RefreshCw, X } from "lucide-react";
import { MarketplaceSellerAuthorization } from "@/components/admin/MarketplaceSellerAuthorization";
import { SecurityScanCard, scanState } from "@/components/admin/SecurityScanCard";
import { PageSkeleton } from "@/components/ui/skeleton";
import type { SecurityScan } from "@/lib/security-scan/scan-server";

type PendingTemplate = {
  id: string;
  dev_id: string;
  name: string;
  description: string | null;
  category: string | null;
  demo_url: string | null;
  delivery_type: string | null;
  price: number | null;
  created_at: string;
  scan: SecurityScan | null;
};

export default function MarketplaceModerationPage() {
  const [templates, setTemplates] = useState<PendingTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanningId, setScanningId] = useState<string | null>(null);
  const [overrideId, setOverrideId] = useState<string | null>(null);
  const [overrideReason, setOverrideReason] = useState("");

  const loadPending = useCallback(async (quiet = false) => {
    if (!quiet) { setLoading(true); setError(null); }
    try {
      const response = await fetch("/api/admin/marketplace/templates", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar a fila.");
      setTemplates(Array.isArray(result.templates) ? result.templates : []);
    } catch (loadError) {
      if (!quiet) setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar a fila.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadPending(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadPending]);

  // Enquanto uma verificação roda no servidor, busca o resultado sem piscar a tela.
  const waitingScan = templates.some(({ scan }) => scan?.status === "running");
  useEffect(() => {
    if (!waitingScan) return;
    const timer = window.setInterval(() => { void loadPending(true); }, 5000);
    return () => window.clearInterval(timer);
  }, [waitingScan, loadPending]);

  const scan = async (templateId: string) => {
    setScanningId(templateId);
    setError(null);
    try {
      const response = await fetch(`/api/admin/marketplace/templates/${templateId}/scan`, { method: "POST" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Não foi possível verificar o site.");
      setTemplates((current) => current.map((template) => template.id === templateId ? { ...template, scan: result.scan } : template));
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : "Não foi possível verificar o site.");
    } finally {
      setScanningId(null);
    }
  };

  const moderate = async (templateId: string, status: "approved" | "rejected", reason?: string) => {
    setBusyId(templateId);
    setError(null);
    try {
      const response = await fetch(`/api/admin/marketplace/templates/${templateId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reason ? { status, overrideReason: reason } : { status }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível moderar o template.");
      setTemplates((current) => current.filter((template) => template.id !== templateId));
      setOverrideId(null);
      setOverrideReason("");
    } catch (moderationError) {
      setError(moderationError instanceof Error ? moderationError.message : "Não foi possível moderar o template.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <PageSkeleton variant="admin-marketplace" />;

  return (
    <section className="min-h-0 flex-1 overflow-y-auto bg-background p-5 sm:p-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-7 flex items-center justify-between gap-4">
          <div><p className="text-xs font-semibold text-accent">Administração</p><h1 className="mt-1 text-3xl font-semibold">Moderação do marketplace</h1><p className="mt-2 text-sm text-foreground/55">Aprove ou recuse os sites enviados pelos desenvolvedores antes de eles aparecerem no Marketplace.</p></div>
          <button type="button" onClick={() => void loadPending()} disabled={loading} aria-label="Atualizar fila" className="flex h-11 w-11 items-center justify-center rounded-xl border border-surface-border bg-surface disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /></button>
        </div>
        {error && <p role="alert" className="mb-5 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-500">{error}</p>}
        <MarketplaceSellerAuthorization />
        {templates.length === 0 ? <div className="rounded-2xl border border-dashed border-surface-border p-12 text-center text-sm text-foreground/50">Não há templates pendentes.</div> : (
          <div className="space-y-4">{templates.map((template) => (
            <article key={template.id} className="rounded-2xl border border-surface-border bg-surface p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1"><h2 className="text-lg font-bold">{template.name}</h2><p className="mt-1 text-xs text-foreground/60">{template.category || "Sem categoria"} · {template.delivery_type || "Entrega não informada"} · {template.price == null ? "Preço não informado" : `R$ ${template.price}`}</p><p className="mt-1 break-all text-[11px] text-foreground/50">Desenvolvedor: {template.dev_id.slice(0, 8)}…</p>
                  {template.description && <p className="mt-3 whitespace-pre-wrap text-sm text-foreground/70">{template.description}</p>}
                  {template.demo_url && <a className="mt-3 inline-block text-xs font-bold text-accent underline" href={template.demo_url} target="_blank" rel="noreferrer">Abrir demonstração</a>}
                  <time className="mt-3 block text-xs text-foreground/50">Enviado em {new Date(template.created_at).toLocaleString("pt-BR")}</time>
                </div>
                <div className="flex gap-2"><button type="button" onClick={() => {
                  const state = scanState(template.scan);
                  if (state === "passed" || state === "attention") void moderate(template.id, "approved");
                  else { setOverrideReason(""); setOverrideId(template.id); }
                }} disabled={busyId !== null || scanningId !== null || ["none", "running"].includes(scanState(template.scan))} className="flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white disabled:opacity-50">{busyId === template.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} Aprovar</button><button type="button" onClick={() => void moderate(template.id, "rejected")} disabled={busyId !== null} className="flex h-10 items-center gap-2 rounded-xl border border-red-500/20 px-3 text-xs font-bold text-red-500 disabled:opacity-50"><X className="h-4 w-4" /> Rejeitar</button></div>
              </div>
              <SecurityScanCard scan={template.scan} busy={scanningId === template.id} disabled={busyId !== null || scanningId !== null} onScan={() => { setOverrideId(null); void scan(template.id); }} />
              {overrideId === template.id && (
                <div className="mt-3 rounded-xl border border-surface-border p-4">
                  <label htmlFor={`override-${template.id}`} className="text-sm font-medium">Por que aprovar mesmo assim?</label>
                  <p className="mt-1 text-xs text-foreground/60">O motivo fica registrado com o seu nome.</p>
                  <textarea id={`override-${template.id}`} value={overrideReason} onChange={(event) => setOverrideReason(event.target.value.slice(0, 500))} rows={2} placeholder="Ex.: conferi o arquivo e a chave é de teste, sem valor." className="mt-2 w-full resize-none rounded-lg border border-surface-border bg-background px-3 py-2 text-sm outline-none focus:border-accent" />
                  <div className="mt-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setOverrideId(null)} className="h-9 rounded-lg border border-surface-border px-3 text-xs">Cancelar</button>
                    <button type="button" onClick={() => void moderate(template.id, "approved", overrideReason.trim())} disabled={busyId !== null || overrideReason.trim().length < 10} className="h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white disabled:opacity-50">Aprovar mesmo assim</button>
                  </div>
                </div>
              )}
            </article>
          ))}</div>
        )}
      </div>
    </section>
  );
}
