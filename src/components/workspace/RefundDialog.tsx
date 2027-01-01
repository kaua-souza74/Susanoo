"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { CircleCheck, Loader2, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { WITHDRAWAL_DAYS } from "@/lib/site-plans";

export type RefundProject = { id: string; name: string; created_at?: string | null };
type RefundRequest = { id: string; project_id: string | null; status: string; created_at: string };

const DAY = 86_400_000;

/** Pedido de reembolso pelo próprio site, com confirmação na hora. O motivo nunca é obrigatório. */
export function RefundDialog({ projects, onClose }: { projects: RefundProject[]; onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0].id : "");
  const [pending, setPending] = useState<RefundRequest[]>([]);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentAt, setSentAt] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase.from("refund_requests").select("id,project_id,status,created_at").eq("status", "requested").then(({ data }) => { if (active && data) setPending(data); });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { active = false; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const project = projects.find((item) => item.id === projectId);
  const already = pending.find((item) => item.project_id === projectId);
  const inTime = Boolean(project?.created_at) && now - new Date(project!.created_at!).getTime() <= WITHDRAWAL_DAYS * DAY;

  const submit = async () => {
    setSending(true); setError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { setError("Sua sessão expirou. Entre de novo."); return; }
      const res = await fetch("/api/refund-requests", {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ project_id: projectId, reason: reason.trim() || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body.error || "Não foi possível enviar. Tente de novo."); return; }
      setSentAt(body.request.created_at);
    } catch { setError("Sem conexão. Tente de novo."); }
    finally { setSending(false); }
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={onClose}>
      <motion.div role="dialog" aria-modal="true" aria-labelledby="refund-title" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }} onClick={(event) => event.stopPropagation()} className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-2xl border border-surface-border bg-surface p-6">
        <div className="flex items-start justify-between gap-4">
          <h2 id="refund-title" className="text-lg font-semibold">{sentAt ? "Pedido recebido" : "Pedir reembolso"}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-foreground/60 hover:bg-foreground/5"><X className="h-5 w-5" /></button>
        </div>
        {sentAt ? (
          <div role="status" className="mt-4">
            <CircleCheck className="h-8 w-8 text-emerald-500" aria-hidden="true" />
            <p className="mt-3 text-sm leading-relaxed text-foreground/75">Registramos seu pedido para {project?.name} em {new Date(sentAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}. A resposta chega nas notificações. A devolução é feita pelo mesmo meio do pagamento.</p>
            <button type="button" onClick={onClose} className="mt-5 h-11 w-full rounded-xl bg-foreground text-sm font-semibold text-background">Entendi</button>
          </div>
        ) : (
          <>
            {projects.length > 1 && (
              <fieldset className="mt-4">
                <legend className="text-sm font-medium">Qual compra?</legend>
                <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                  {projects.map((item) => (
                    <button key={item.id} type="button" aria-pressed={projectId === item.id} onClick={() => { setProjectId(item.id); setError(null); }} className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-sm ring-1 transition-colors ${projectId === item.id ? "bg-foreground text-background ring-foreground" : "ring-surface-border hover:bg-foreground/5"}`}>
                      <span className="truncate">{item.name}</span>
                      {item.created_at ? <span className="shrink-0 text-xs opacity-70">{new Date(item.created_at).toLocaleDateString("pt-BR")}</span> : null}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            {project && !already && (
              <p className="mt-4 text-sm leading-relaxed text-foreground/75">
                {inTime
                  ? `Esta compra tem menos de ${WITHDRAWAL_DAYS} dias. Você recebe o valor inteiro de volta e não precisa explicar o motivo. O projeto é cancelado.`
                  : `Esta compra tem mais de ${WITHDRAWAL_DAYS} dias. Se você recebeu o site há menos de ${WITHDRAWAL_DAYS} dias, a devolução também é integral. Fora desse prazo, a equipe analisa casos como erro não corrigido, site não entregue ou diferente do combinado.`}
              </p>
            )}
            {already ? (
              <p role="status" className="mt-4 text-sm leading-relaxed text-foreground/75">Já recebemos um pedido para esta compra em {new Date(already.created_at).toLocaleDateString("pt-BR")}. A equipe está analisando.</p>
            ) : (
              <>
                <label className="mt-4 block text-sm font-medium">
                  {inTime ? "Quer contar o motivo? (opcional)" : "O que aconteceu? (opcional, mas ajuda na análise)"}
                  <textarea value={reason} onChange={(event) => setReason(event.target.value.slice(0, 1000))} rows={3} className="field-input mt-1.5 w-full resize-none" />
                </label>
                {error ? <p role="alert" className="mt-3 text-sm text-red-500">{error}</p> : null}
                <button type="button" disabled={sending || !projectId} onClick={() => void submit()} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-foreground text-sm font-semibold text-background transition-transform active:scale-[0.98] disabled:opacity-50">
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Pedir reembolso
                </button>
              </>
            )}
          </>
        )}
      </motion.div>
    </motion.div>
  );
}
