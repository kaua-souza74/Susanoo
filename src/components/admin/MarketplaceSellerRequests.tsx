"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Skeleton } from "@/components/ui/skeleton";

type SellerRequest = { user_id: string; chat_id: string; name: string; requested_at: string };

export function MarketplaceSellerRequests() {
  const [requests, setRequests] = useState<SellerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/admin/marketplace/seller-requests", { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os pedidos.");
      if (signal?.aborted) return;
      setRequests(result.requests ?? []);
      setError(null);
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "Falha ao carregar pedidos.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    const refresh = window.setInterval(() => { if (document.visibilityState === "visible") void load(controller.signal); }, 30000);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearInterval(refresh); };
  }, [load]);

  async function review(userId: string, action: "approve" | "needs_update") {
    if (busy) return;
    if (action === "approve" && !window.confirm("Autorizar esta conta a enviar sites para moderação? Cada produto continuará sujeito à aprovação.")) return;
    setBusy(true); setError(null);
    try {
      const response = await fetch("/api/admin/marketplace/seller-requests", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, action, ...(action === "needs_update" ? { feedback } : {}) }),
      });
      const result = await response.json();
      if (!response.ok || result.reviewed !== true) throw new Error(result.error || "A revisão não foi confirmada.");
      setEditing(null); setFeedback("");
      await load();
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Falha ao revisar pedido."); }
    finally { setBusy(false); }
  }

  return <section aria-labelledby="seller-requests-title" className="mb-6 rounded-2xl border border-surface-border bg-surface p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="seller-requests-title" className="font-bold">Pedidos de autorização para enviar sites {!loading && !error && `(${requests.length})`}</h2><button type="button" disabled={busy} onClick={() => void load()} className="text-sm font-semibold text-accent disabled:opacity-50">Atualizar pedidos</button></div>
    {loading && <div role="status" aria-label="Carregando pedidos de autorização" aria-busy="true" className="mt-3 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
    {!loading && !error && !requests.length && <p className="mt-3 text-sm text-foreground/60">Nenhum pedido pendente.</p>}
    <ul className="mt-4 space-y-4">{requests.map(request => <li key={request.user_id} className="rounded-xl border border-surface-border p-4">
      <p className="font-semibold">{request.name}</p><p className="mt-1 text-xs text-foreground/60">Solicitou autorização para enviar templates · {new Date(request.requested_at).toLocaleString("pt-BR")}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={() => void review(request.user_id, "approve")} className="rounded-lg bg-accent px-3 py-2 text-sm font-bold text-white disabled:opacity-50">Autorizar conta</button>
        <button type="button" disabled={busy} onClick={() => { setEditing(request.user_id); setFeedback(""); }} className="rounded-lg border border-surface-border px-3 py-2 text-sm disabled:opacity-50">Pedir atualização</button>
        <Link href={`/admin/chat?chatId=${encodeURIComponent(request.chat_id)}`} prefetch={false} className="rounded-lg border border-surface-border px-3 py-2 text-sm">Entrar em contato</Link>
      </div>
      {editing === request.user_id && <form className="mt-4" onSubmit={event => { event.preventDefault(); void review(request.user_id, "needs_update"); }}>
        <label htmlFor={`feedback-${request.user_id}`} className="block text-sm font-semibold">O que o desenvolvedor precisa atualizar?</label>
        <textarea id={`feedback-${request.user_id}`} required maxLength={1000} value={feedback} onChange={event => setFeedback(event.target.value)} className="mt-2 w-full rounded-lg border border-surface-border bg-background p-3 text-sm" />
        <button disabled={busy || !feedback.trim()} className="mt-2 rounded-lg bg-foreground px-3 py-2 text-sm text-background disabled:opacity-50">Enviar orientação</button>
      </form>}
    </li>)}</ul>
  </section>;
}
