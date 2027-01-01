"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Headset, Loader2, LockKeyhole, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

type Call = { id: string; opened_by: string | null; created_at: string; expires_at: string };
type Target = { id: string; isProject: boolean };

const day = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "long" });

async function send(method: "POST" | "DELETE", target: Target, reason?: string) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return { error: "Sua sessão expirou. Entre de novo." };
  try {
    const res = await fetch("/api/chat/support-call", {
      method,
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ [target.isProject ? "project_id" : "chat_id"]: target.id, reason }),
    });
    const body = await res.json().catch(() => ({}));
    return res.ok ? { call: body.call as Call | undefined } : { error: (body.error as string) || "Não foi possível concluir. Tente de novo." };
  } catch { return { error: "Sem conexão. Tente de novo." }; }
}

/** Mostra quem lê a conversa e deixa a pessoa abrir o chat para a equipe Susanoo, ou encerrar esse acesso. */
export function SupportCallStrip({ target, userId }: { target: Target; userId: string }) {
  const [call, setCall] = useState<Call | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const column = target.isProject ? "project_id" : "chat_id";

  const load = useCallback(async () => {
    const { data, error: loadError } = await supabase.from("support_calls").select("id,opened_by,created_at,expires_at")
      .eq(column, target.id).is("closed_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    // Sem resposta, não afirma que a conversa está fechada para a equipe.
    setCall(loadError ? undefined : data);
  }, [column, target.id]);

  useEffect(() => {
    queueMicrotask(() => void load());
    const onVisible = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const start = async () => {
    setBusy(true); setError(null);
    const result = await send("POST", target, reason.trim() || undefined);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setCall(result.call ?? null); setReason(""); setOpen(false);
  };
  const stop = async () => {
    setBusy(true); setError(null);
    const result = await send("DELETE", target);
    setBusy(false);
    if (result.error) setError(result.error); else setCall(null);
  };

  return (
    <div className={`shrink-0 border-b border-surface-border px-3 py-2 sm:px-6 ${call ? "bg-accent/10" : ""}`}>
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-[13px] leading-snug text-foreground/70">
          {call ? <Eye className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" /> : call === null ? <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
          {call ? `A equipe Susanoo está vendo esta conversa, até ${day(call.expires_at)} ou até o chamado ser encerrado.`
            : call === null ? "Só vocês leem esta conversa. A Susanoo só vê se for chamada."
            : "Precisa de ajuda nesta conversa?"}
        </p>
        {call ? (call.opened_by === userId ? (
          <button type="button" disabled={busy} onClick={() => void stop()} className="h-8 shrink-0 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-50">Encerrar</button>
        ) : null) : (
          <button type="button" onClick={() => { setError(null); setOpen(true); }} className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-foreground px-3 text-[13px] font-medium text-background transition-transform active:scale-[0.97]"><Headset className="h-3.5 w-3.5" aria-hidden="true" /> Chamar a Susanoo</button>
        )}
      </div>
      {error && !open ? <p role="alert" className="mx-auto mt-1 max-w-3xl text-[13px] text-red-500">{error}</p> : null}

      <AnimatePresence>
        {open ? (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[200] flex items-end justify-center bg-black/60 p-4 sm:items-center" onClick={() => setOpen(false)}>
            <motion.div role="dialog" aria-modal="true" aria-labelledby="support-call-title" initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }} onClick={(event) => event.stopPropagation()} className="max-h-[90svh] w-full max-w-md overflow-y-auto rounded-2xl border border-surface-border bg-surface p-6">
              <div className="flex items-start justify-between gap-4">
                <h2 id="support-call-title" className="text-lg font-semibold">Chamar a Susanoo para este chat?</h2>
                <button type="button" onClick={() => setOpen(false)} aria-label="Fechar" className="rounded-lg p-1 text-foreground/60 hover:bg-foreground/5"><X className="h-5 w-5" /></button>
              </div>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-relaxed text-foreground/75">
                <li>A equipe passa a ver <strong className="font-semibold text-foreground">toda esta conversa</strong>, inclusive as mensagens antigas e os arquivos, e pode responder aqui.</li>
                <li>A outra pessoa recebe um aviso de que a equipe foi chamada.</li>
                <li>Você encerra quando quiser. Sem isso, o acesso termina sozinho em 30 dias.</li>
              </ul>
              <label className="mt-4 block text-sm font-medium">
                O que aconteceu? (opcional)
                <textarea value={reason} onChange={(event) => setReason(event.target.value.slice(0, 500))} rows={3} className="field-input mt-1.5 w-full resize-none" placeholder="Ex.: atraso na entrega ou pedido de pagamento por fora" />
              </label>
              {error ? <p role="alert" className="mt-3 text-sm text-red-500">{error}</p> : null}
              <button type="button" disabled={busy} onClick={() => void start()} className="mt-5 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-white transition-transform active:scale-[0.98] disabled:opacity-60">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Headset className="h-4 w-4" />} Chamar a Susanoo
              </button>
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
