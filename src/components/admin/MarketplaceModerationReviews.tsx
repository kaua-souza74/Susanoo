"use client";

import { useCallback, useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";

type Removal = { id: number; template_id: string; template_name: string; reason: string; removed_at: string };
type Review = {
  user_id: string;
  name: string;
  removed_project_count: number;
  publishing_suspended: boolean;
  review_required: boolean;
  last_removal_at: string | null;
  reviewed_at: string | null;
  review_notes: string | null;
  removals: Removal[];
};

export function MarketplaceModerationReviews() {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const response = await fetch("/api/admin/marketplace/moderation-reviews", { cache: "no-store", signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar a fila de moderação.");
      if (signal?.aborted) return;
      setReviews(result.reviews ?? []);
      setError(null);
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : "Falha ao carregar a fila.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(controller.signal), 0);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load(controller.signal);
    }, 30000);
    return () => { controller.abort(); window.clearTimeout(timer); window.clearInterval(interval); };
  }, [load]);

  async function decide(userId: string, action: "restore" | "keep_suspended") {
    const note = notes[userId]?.trim() ?? "";
    if (note.length < 10 || note.length > 1000 || busyId) return;
    const prompt = action === "restore"
      ? "Registrar a revisão e restabelecer a autorização de publicação?"
      : "Registrar a revisão e manter a publicação suspensa?";
    if (!window.confirm(prompt)) return;
    setBusyId(userId);
    setError(null);
    try {
      const response = await fetch("/api/admin/marketplace/moderation-reviews", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user_id: userId, action, notes: note }),
      });
      const result = await response.json();
      if (!response.ok || result.reviewed !== true) throw new Error(result.error || "A revisão não foi confirmada.");
      setNotes(current => ({ ...current, [userId]: "" }));
      await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível concluir a revisão.");
    } finally {
      setBusyId(null);
    }
  }

  return <section aria-labelledby="marketplace-moderation-title" className="mb-6 rounded-2xl border border-amber-500/25 bg-surface p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="marketplace-moderation-title" className="font-bold">Revisões de moderação do Marketplace {!loading && !error && `(${reviews.filter(row => row.review_required).length} pendentes)`}</h2>
      <button type="button" disabled={busyId !== null} onClick={() => void load()} className="text-sm font-semibold text-accent disabled:opacity-50">Atualizar fila</button>
    </div>
    <p className="mt-2 text-sm leading-relaxed text-foreground/60">A segunda remoção de um projeto distinto suspende novas publicações e pede revisão humana. Nenhuma conta ou projeto de cliente é apagado automaticamente.</p>
    {loading && <div role="status" aria-label="Carregando revisões" aria-busy="true" className="mt-4 space-y-2"><Skeleton className="h-4 w-2/3" /><Skeleton className="h-4 w-1/2" /></div>}
    {error && <p role="alert" className="mt-3 text-sm text-red-500">{error}</p>}
    {!loading && !error && !reviews.length && <p className="mt-3 text-sm text-foreground/60">Nenhuma suspensão para revisar.</p>}
    <ul className="mt-4 space-y-4">{reviews.map(review => <li key={review.user_id} className="rounded-xl border border-surface-border bg-background/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{review.name}</p>
        <span className={`rounded-full px-2 py-1 text-xs font-bold ${review.review_required ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-white/10 text-foreground/60"}`}>
          {review.review_required ? "Aguardando revisão" : "Suspensão mantida"}
        </span>
      </div>
      <p className="mt-1 text-xs text-foreground/55">{review.removed_project_count} projeto(s) distinto(s) removido(s) · última remoção {review.last_removal_at ? new Date(review.last_removal_at).toLocaleString("pt-BR") : "sem data"}</p>
      {!!review.review_notes && <p className="mt-2 text-sm text-foreground/65">Decisão anterior: {review.review_notes}</p>}
      {!!review.removals.length && <ul className="mt-3 space-y-2">{review.removals.map(removal => <li key={removal.id} className="rounded-lg border border-surface-border p-3 text-sm">
        <p className="font-semibold">{removal.template_name} <span className="font-normal text-foreground/50">· {new Date(removal.removed_at).toLocaleString("pt-BR")}</span></p>
        <p className="mt-1 whitespace-pre-wrap text-foreground/65">{removal.reason}</p>
      </li>)}</ul>}
      <label className="mt-4 block text-sm font-semibold" htmlFor={`moderation-notes-${review.user_id}`}>Motivo da decisão</label>
      <textarea id={`moderation-notes-${review.user_id}`} value={notes[review.user_id] ?? ""} onChange={event => setNotes(current => ({ ...current, [review.user_id]: event.target.value }))} maxLength={1000} rows={3} className="mt-2 w-full rounded-xl border border-surface-border bg-background p-3 text-sm" placeholder="Registre a análise, os elementos considerados e a decisão (10 a 1000 caracteres)." />
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" disabled={busyId !== null || (notes[review.user_id]?.trim().length ?? 0) < 10} onClick={() => void decide(review.user_id, "restore")} className="rounded-lg bg-accent px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Restabelecer publicações</button>
        <button type="button" disabled={busyId !== null || (notes[review.user_id]?.trim().length ?? 0) < 10} onClick={() => void decide(review.user_id, "keep_suspended")} className="rounded-lg border border-surface-border px-4 py-2 text-sm font-bold disabled:opacity-50">Manter suspensão</button>
      </div>
    </li>)}</ul>
  </section>;
}

