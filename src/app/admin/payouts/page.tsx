"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Loader2, Wallet, X } from "lucide-react";

type Account = {
  holder_name: string;
  document_type: "cpf" | "cnpj";
  document: string;
  pix_key_type: string;
  pix_key: string;
  status: "pending" | "verified" | "rejected";
  review_note: string | null;
};
type Balance = { totalSalesCents: number; onHoldCents: number; availableCents: number; paidOutCents: number; salesCount: number };
type Developer = { id: string; name: string | null; email: string | null; account: Account | null; balance: Balance; request: { id: string; amount_cents: number; created_at: string } | null };
type Payout = { id: string; dev_id: string; amount_cents: number; status: "paid" | "reversed"; reference: string | null; paid_at: string; developerName: string | null };

const money = (cents: number) => (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const STATUS = {
  pending: { label: "Em análise", cls: "bg-amber-500/10 text-amber-300" },
  verified: { label: "Verificada", cls: "bg-emerald-500/10 text-emerald-400" },
  rejected: { label: "Recusada", cls: "bg-red-500/10 text-red-400" },
} as const;

async function fetchPayouts() {
  const res = await fetch("/api/admin/payouts", { cache: "no-store" });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "Não foi possível carregar os repasses.");
  return data as { developers: Developer[]; payouts: Payout[] };
}

function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" aria-label="Copiar" onClick={() => void navigator.clipboard.writeText(value).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1200); })} className="rounded p-1 text-foreground/50 hover:bg-foreground/5 hover:text-foreground">
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export default function AdminPayoutsPage() {
  const [developers, setDevelopers] = useState<Developer[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [payForm, setPayForm] = useState<{ devId: string; amount: string; reference: string } | null>(null);

  const load = useCallback(() => fetchPayouts()
    .then((data) => { setDevelopers(data.developers); setPayouts(data.payouts); setError(null); })
    .catch((e: unknown) => setError(e instanceof Error ? e.message : "Erro ao carregar."))
    .finally(() => setLoading(false)), []);

  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, payload: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await fetch("/api/admin/payouts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "A ação falhou.");
      setPayForm(null);
      await load();
    } catch (e) {
      window.alert(e instanceof Error ? e.message : "A ação falhou.");
    } finally {
      setBusy(null);
    }
  };

  const reject = (devId: string) => {
    const note = window.prompt("Motivo da recusa (o desenvolvedor vai ver):")?.trim();
    if (note) void act(`review-${devId}`, { action: "review", devId, status: "rejected", note });
  };

  const rejectRequest = (requestId: string) => {
    const note = window.prompt("Motivo da recusa do saque (o desenvolvedor vai ver):")?.trim();
    if (note) void act(`request-${requestId}`, { action: "reject_request", requestId, note });
  };

  const submitPay = (event: React.FormEvent) => {
    event.preventDefault();
    if (!payForm) return;
    const amountCents = Math.round(Number(payForm.amount.replace(/\./g, "").replace(",", ".")) * 100);
    void act(`pay-${payForm.devId}`, { action: "pay", devId: payForm.devId, amountCents, reference: payForm.reference });
  };

  if (loading) return <div className="flex items-center gap-2 p-8 text-sm text-foreground/60"><Loader2 className="h-4 w-4 animate-spin" /> Carregando repasses...</div>;

  return (
    <div className="mx-auto max-w-6xl space-y-10 p-6 md:p-10">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold"><Wallet className="h-6 w-6 text-accent" /> Repasses</h1>
        <p className="mt-1 max-w-3xl text-sm text-foreground/65">
          Envie o Pix pelo app do banco e depois registre aqui com o ID da transação. Esta tela não envia dinheiro: ela só anota o repasse, desconta do saldo do desenvolvedor e fecha o pedido de saque.
        </p>
      </header>

      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}

      <section className="space-y-3">
        <h2 className="font-semibold">Desenvolvedores</h2>
        {developers.length === 0 && <p className="text-sm text-foreground/60">Nenhum desenvolvedor com vendas ou conta cadastrada.</p>}
        {developers.map((dev) => {
          const status = dev.account ? STATUS[dev.account.status] : null;
          return (
            <article key={dev.id} className="rounded-2xl p-5 ring-1 ring-surface-border">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-medium">{dev.name || "Sem nome"}</p>
                  <p className="text-xs text-foreground/60">{dev.email}</p>
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-foreground/55">Disponível</dt><dd className="font-semibold tabular-nums text-accent">{money(dev.balance.availableCents)}</dd></div>
                  <div><dt className="text-xs text-foreground/55">Em retenção</dt><dd className="tabular-nums">{money(dev.balance.onHoldCents)}</dd></div>
                  <div><dt className="text-xs text-foreground/55">Já pago</dt><dd className="tabular-nums">{money(dev.balance.paidOutCents)}</dd></div>
                  <div><dt className="text-xs text-foreground/55">Vendas</dt><dd className="tabular-nums">{dev.balance.salesCount}</dd></div>
                </dl>
              </div>

              {dev.request && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent/10 p-4 text-sm ring-1 ring-accent/30">
                  <p>
                    <strong className="font-semibold">Pediu saque de {money(dev.request.amount_cents)}</strong> em {new Date(dev.request.created_at).toLocaleDateString("pt-BR")}.
                    {dev.balance.availableCents < dev.request.amount_cents && <span className="mt-1 block text-amber-300">O saldo caiu depois do pedido, provavelmente por estorno. Envie no máximo {money(dev.balance.availableCents)}.</span>}
                    {dev.account?.status !== "verified" && <span className="mt-1 block text-amber-300">A conta Pix mudou e precisa ser aprovada antes do envio.</span>}
                  </p>
                  <button type="button" disabled={busy !== null} onClick={() => rejectRequest(dev.request!.id)} className="h-9 rounded-lg px-3 ring-1 ring-surface-border hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50">Recusar pedido</button>
                </div>
              )}

              <div className="mt-4 border-t border-surface-border pt-4 text-sm">
                {!dev.account ? (
                  <p className="text-foreground/60">Ainda não cadastrou conta de recebimento.</p>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    {status && <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}>{status.label}</span>}
                    <span>{dev.account.holder_name}</span>
                    <span className="flex items-center gap-1 tabular-nums">{dev.account.document_type.toUpperCase()} {dev.account.document} <CopyButton value={dev.account.document} /></span>
                    <span className="flex items-center gap-1">Pix ({dev.account.pix_key_type}): {dev.account.pix_key} <CopyButton value={dev.account.pix_key} /></span>
                    {dev.account.status === "rejected" && dev.account.review_note && <span className="text-xs text-red-300">Motivo: {dev.account.review_note}</span>}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {dev.account && dev.account.status !== "verified" && (
                  <button type="button" disabled={busy !== null} onClick={() => void act(`review-${dev.id}`, { action: "review", devId: dev.id, status: "verified" })} className="h-9 rounded-lg bg-emerald-500/15 px-3 text-sm text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50">
                    Aprovar conta
                  </button>
                )}
                {dev.account && dev.account.status !== "rejected" && (
                  <button type="button" disabled={busy !== null} onClick={() => reject(dev.id)} className="h-9 rounded-lg px-3 text-sm ring-1 ring-surface-border hover:bg-red-500/10 hover:text-red-300 disabled:opacity-50">
                    Recusar conta
                  </button>
                )}
                {dev.account?.status === "verified" && dev.balance.availableCents > 0 && payForm?.devId !== dev.id && (
                  <button type="button" onClick={() => setPayForm({ devId: dev.id, amount: (Math.min(dev.request?.amount_cents ?? Infinity, dev.balance.availableCents) / 100).toFixed(2).replace(".", ","), reference: "" })} className="h-9 rounded-lg bg-accent px-3 text-sm font-medium text-white">
                    Registrar Pix enviado
                  </button>
                )}
              </div>

              {payForm?.devId === dev.id && (
                <form onSubmit={submitPay} className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-foreground/[0.03] p-4">
                  <label className="text-sm">
                    <span className="mb-1 block text-foreground/65">Valor enviado (R$)</span>
                    <input value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} inputMode="decimal" className="h-10 w-36 rounded-lg bg-foreground/[0.05] px-3 outline-none focus:ring-1 focus:ring-accent/40" />
                  </label>
                  <label className="min-w-64 flex-1 text-sm">
                    <span className="mb-1 block text-foreground/65">ID da transação Pix (E2E) ou referência</span>
                    <input value={payForm.reference} onChange={(e) => setPayForm({ ...payForm, reference: e.target.value })} className="h-10 w-full rounded-lg bg-foreground/[0.05] px-3 outline-none focus:ring-1 focus:ring-accent/40" />
                  </label>
                  <button type="submit" disabled={busy !== null} className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-white disabled:opacity-50">Registrar</button>
                  <button type="button" onClick={() => setPayForm(null)} aria-label="Cancelar" className="flex h-10 w-10 items-center justify-center rounded-lg ring-1 ring-surface-border"><X className="h-4 w-4" /></button>
                </form>
              )}
            </article>
          );
        })}
      </section>

      <section>
        <h2 className="mb-3 font-semibold">Últimos repasses</h2>
        {payouts.length === 0 ? <p className="text-sm text-foreground/60">Nenhum repasse registrado.</p> : (
          <ul className="divide-y divide-surface-border rounded-xl ring-1 ring-surface-border">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                <span>{new Date(p.paid_at).toLocaleDateString("pt-BR")} · {p.developerName || "Sem nome"} · <span className="text-foreground/60">{p.reference}</span></span>
                <span className="flex items-center gap-3">
                  <span className={`tabular-nums font-medium ${p.status === "reversed" ? "text-foreground/45 line-through" : ""}`}>{money(p.amount_cents)}</span>
                  {p.status === "paid" && (
                    <button type="button" disabled={busy !== null} onClick={() => { if (window.confirm("Marcar este repasse como desfeito? O valor volta para o saldo do desenvolvedor.")) void act(`reverse-${p.id}`, { action: "reverse", payoutId: p.id }); }} className="text-xs text-foreground/55 underline hover:text-red-300">
                      Desfazer
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
