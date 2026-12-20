"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, Loader2, MessageSquareText, Trash2, UserRound, Users, WandSparkles } from "lucide-react";
import { AiSummaryCard } from "@/components/AiSummaryCard";
import { PageSkeleton } from "@/components/ui/skeleton";
import { StatusSelect, type StatusOption } from "@/components/ui/status-select";

type RequestRow = {
  id: string;
  project_name: string;
  business_type: string;
  description: string;
  requirements: string | null;
  budget_range: string | null;
  desired_deadline: string | null;
  reference_url: string | null;
  assignment_type: "team" | "developer";
  status: string;
  chat_id: string | null;
  created_at: string;
  client: { name: string | null; email: string | null } | null;
  developer: { name: string | null; email: string | null } | null;
};

const STATUS_OPTIONS: StatusOption[] = [
  { value: "submitted", label: "Enviado" },
  { value: "triage", label: "Em análise", tone: "progress" },
  { value: "quoted", label: "Proposta enviada", tone: "progress" },
  { value: "accepted", label: "Aceito", tone: "progress" },
  { value: "in_progress", label: "Em desenvolvimento", tone: "progress" },
  { value: "delivered", label: "Entregue", tone: "success" },
  { value: "cancelled", label: "Cancelado", tone: "danger" },
];

export default function AdminCustomRequestsPage() {
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch('/api/admin/requests', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Não foi possível carregar os pedidos.");
        if (active) setRequests(result.requests);
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : "Não foi possível carregar os pedidos.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  const updateStatus = async (id: string, status: string) => {
    setUpdatingId(id);
    setLoadError(null);
    try {
      const response = await fetch('/api/admin/requests', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível atualizar o pedido.");
      setRequests((current) => current.map((item) => item.id === id ? { ...item, status: result.request.status } : item));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível atualizar o pedido.");
    } finally {
      setUpdatingId(null);
    }
  };

  const deleteRequest = async (id: string) => {
    setDeletingId(id);
    setLoadError(null);
    try {
      const response = await fetch(`/api/admin/requests?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Não foi possível apagar o pedido.");
      setRequests((current) => current.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Não foi possível apagar o pedido.");
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) return <PageSkeleton variant="admin-requests" />;

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto bg-background px-4 py-6 text-foreground sm:px-8">
      <div className="mx-auto w-full max-w-7xl">
        {loadError && <p role="alert" className="mb-5 rounded-xl border border-red-500/30 p-4 text-sm text-red-500">{loadError}</p>}
        <div className="mb-7 flex items-end justify-between gap-4"><div><h1 className="mt-1 text-3xl font-semibold tracking-tight">Sites personalizados</h1><p className="mt-1 text-sm text-foreground/60">Pedidos de sites feitos sob medida. Defina o status e converse com o cliente pelo chat.</p></div><span className="rounded-full bg-accent/10 px-3 py-1.5 text-xs font-semibold text-accent">{requests.length} pedidos</span></div>

        {loadError && requests.length === 0 ? <p className="py-12 text-center text-sm text-foreground/50">A listagem não pôde ser carregada.</p> : requests.length === 0 ? <div className="flex flex-col items-center rounded-2xl border border-dashed border-surface-border bg-surface/40 px-6 py-20 text-center"><WandSparkles className="h-8 w-8 text-accent" /><h2 className="mt-4 font-semibold">Nenhum briefing recebido</h2></div> : (
          <div className="grid gap-5 xl:grid-cols-2">{requests.map((request) => <article key={request.id} className="rounded-2xl bg-surface p-5 shadow-sm ring-1 ring-surface-border sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4"><div><span className="text-xs font-semibold text-accent">{request.business_type}</span><h2 className="mt-1 text-xl font-semibold">{request.project_name}</h2><p className="mt-1 text-xs font-bold text-foreground/60">{request.client?.name || request.client?.email || "Cliente"}</p></div><div className="flex items-center gap-2">{updatingId === request.id ? <Loader2 className="h-4 w-4 animate-spin text-accent" /> : null}<StatusSelect label={`Status de ${request.project_name}`} value={request.status} options={STATUS_OPTIONS} onChange={(v) => updateStatus(request.id, v)} disabled={updatingId === request.id} /></div></div>
            <p className="mt-5 whitespace-pre-line text-sm leading-relaxed text-foreground/60">{request.description}</p>
            {request.requirements ? <div className="mt-4 rounded-2xl bg-background p-4"><span className="text-xs font-semibold text-foreground/50">Recursos desejados</span><p className="mt-1 text-xs font-medium text-foreground/65">{request.requirements}</p></div> : null}
            <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-bold text-foreground/50"><span className="flex items-center gap-1.5 rounded-full bg-background px-3 py-2">{request.assignment_type === "team" ? <Users className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}{request.assignment_type === "team" ? "Equipe Susanoo" : request.developer?.name || "Desenvolvedor escolhido"}</span>{request.budget_range ? <span className="rounded-full bg-background px-3 py-2">{request.budget_range}</span> : null}{request.desired_deadline ? <span className="flex items-center gap-1.5 rounded-full bg-background px-3 py-2"><CalendarDays className="h-3.5 w-3.5" />{new Date(`${request.desired_deadline}T12:00:00`).toLocaleDateString("pt-BR")}</span> : null}</div>
            <div className="mt-5"><AiSummaryCard target={{ request: request.id }} /></div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-surface-border pt-4"><span className="text-xs font-bold text-foreground/50">Recebido em {new Date(request.created_at).toLocaleString("pt-BR")}</span><div className="flex flex-wrap items-center gap-2">{confirmDeleteId === request.id ? <span className="flex items-center gap-2 rounded-full bg-red-500/10 py-1 pl-3 pr-1 text-[11px] font-semibold text-red-400">Apagar pedido?<button type="button" onClick={() => void deleteRequest(request.id)} disabled={deletingId === request.id} className="flex items-center gap-1.5 rounded-full bg-red-500 px-3 py-1.5 text-white disabled:opacity-50">{deletingId === request.id ? <Loader2 className="h-3 w-3 animate-spin" /> : null}Apagar</button><button type="button" onClick={() => setConfirmDeleteId(null)} disabled={deletingId === request.id} className="rounded-full px-2.5 py-1.5 text-foreground/60 hover:text-foreground">Cancelar</button></span> : <button type="button" onClick={() => setConfirmDeleteId(request.id)} aria-label={`Apagar pedido ${request.project_name}`} title="Apagar pedido" className="flex h-8 w-8 items-center justify-center rounded-full text-foreground/45 ring-1 ring-surface-border transition-colors hover:bg-red-500/10 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>}{request.reference_url ? <a href={request.reference_url} target="_blank" rel="noreferrer" className="rounded-full border border-surface-border px-4 py-2 text-[11px] font-semibold">Ver referência</a> : null}{request.chat_id ? <Link href="/admin/chat" className="flex items-center gap-2 rounded-full bg-foreground px-4 py-2 text-[11px] font-semibold text-background"><MessageSquareText className="h-3.5 w-3.5" /> Abrir chat</Link> : null}</div></div>
          </article>)}</div>
        )}
      </div>
    </div>
  );
}
