"use client";

import { useCallback, useEffect, useState } from "react";
import { WITHDRAWAL_DAYS } from "@/lib/site-plans";

type Row = { id: string; project_name: string; client_name: string; reason: string | null; created_at: string; project: { created_at: string } | null };
const DAY = 86_400_000;
const ghost = "h-9 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-50";

/** Pedidos de reembolso em aberto. A devolução é feita no Mercado Pago; aqui a equipe registra a resposta. */
export function RefundRequests() {
  const [rows, setRows] = useState<Row[]>([]);
  const [refusing, setRefusing] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/refund-requests", { cache: "no-store" }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (res?.ok && json) setRows(json.requests); else setError("Não foi possível carregar os pedidos de reembolso.");
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  const reply = async (id: string, status: "refunded" | "refused") => {
    setBusy(true); setError(null);
    const res = await fetch(`/api/admin/refund-requests/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status, answer: status === "refused" ? answer : undefined }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) { setError(json?.error || "Não foi possível salvar."); return; }
    setRefusing(null); setAnswer(""); await load();
  };

  if (!rows.length) return error ? <p role="alert" className="mb-4 text-sm text-red-400">{error}</p> : null;
  return (
    <section className="mb-6 rounded-2xl bg-surface p-5 ring-1 ring-amber-500/30">
      <h2 className="font-semibold">Pedidos de reembolso ({rows.length})</h2>
      <p className="mt-1 text-[13px] text-foreground/60">Devolva o valor no painel do Mercado Pago primeiro. Depois marque aqui para avisar o cliente.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>}
      <ul className="mt-4 divide-y divide-surface-border">
        {rows.map((row) => {
          const days = row.project ? Math.floor((Date.parse(row.created_at) - Date.parse(row.project.created_at)) / DAY) : null;
          const inTime = row.project !== null && Date.parse(row.created_at) - Date.parse(row.project.created_at) <= WITHDRAWAL_DAYS * DAY;
          return (
            <li key={row.id} className="py-4 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{row.project_name} <span className="font-normal text-foreground/60">· {row.client_name}</span></p>
                  <p className={`mt-1 text-[13px] ${inTime ? "text-amber-400" : "text-foreground/60"}`}>
                    {inTime ? `Pedido ${days === 0 ? "no dia da compra" : `${days} dia(s) depois da compra`}. A devolução integral é obrigatória.` : `${days === null ? "Projeto removido." : `Pedido ${days} dias depois da compra.`} Confira se o site foi entregue há menos de ${WITHDRAWAL_DAYS} dias ou se há erro não corrigido.`}
                  </p>
                  {row.reason && <p className="mt-1 max-w-2xl text-[13px] text-foreground/75">“{row.reason}”</p>}
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void reply(row.id, "refunded")} className="h-9 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-50">Já devolvi</button>
                  {!inTime && <button type="button" disabled={busy} onClick={() => { setRefusing(refusing === row.id ? null : row.id); setAnswer(""); }} aria-expanded={refusing === row.id} className={ghost}>Recusar</button>}
                </div>
              </div>
              {refusing === row.id && (
                <div className="mt-3 flex flex-wrap gap-2">
                  <input value={answer} onChange={(event) => setAnswer(event.target.value.slice(0, 1000))} aria-label="Motivo da recusa" placeholder="Explique o motivo ao cliente" className="field-input h-9 min-w-56 flex-1" />
                  <button type="button" disabled={busy || answer.trim().length < 10} onClick={() => void reply(row.id, "refused")} className={ghost}>Enviar recusa</button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
