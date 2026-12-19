"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, Wallet } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { SelectMenu } from "@/components/ui/select-menu";
import { PIX_KEY_LABELS, isValidCnpj, isValidCpf, normalizePixKey, type DocumentType, type PixKeyType } from "@/lib/payouts/validation";

type Account = {
  holderName: string;
  documentType: DocumentType;
  documentMasked: string;
  pixKeyType: PixKeyType;
  pixKeyMasked: string;
  status: "pending" | "verified" | "rejected";
  reviewNote: string | null;
  updatedAt: string;
};

type Balance = {
  totalSalesCents: number;
  onHoldCents: number;
  availableCents: number;
  paidOutCents: number;
  salesCount: number;
  releases: { cents: number; releaseAt: string; name: string | null }[];
};

type HoldDays = { pix: number; card: number };
type LastRequest = { amountCents: number; status: "requested" | "paid" | "rejected"; reviewNote: string | null; createdAt: string };

type Payout = { id: string; amountCents: number; status: "paid" | "reversed"; reference: string | null; paidAt: string };

const brl = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
const date = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

const STATUS = {
  pending: { label: "Em análise", icon: Clock, cls: "bg-amber-500/10 text-amber-400" },
  verified: { label: "Verificada", icon: CheckCircle2, cls: "bg-emerald-500/10 text-emerald-400" },
  rejected: { label: "Recusada", icon: AlertCircle, cls: "bg-red-500/10 text-red-400" },
} as const;

const PIX_OPTIONS = (Object.keys(PIX_KEY_LABELS) as PixKeyType[]).map((value) => ({ value, label: PIX_KEY_LABELS[value] }));
const DOC_OPTIONS = [{ value: "cpf", label: "CPF (pessoa física)" }, { value: "cnpj", label: "CNPJ (MEI ou empresa)" }];

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new Error("Sua sessão expirou. Entre novamente.");
  return { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" };
}

async function fetchPayouts() {
  const response = await fetch("/api/developer/payouts", { headers: await authHeaders(), cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "Não foi possível carregar seus recebimentos.");
  return data as { account: Account | null; balance: Balance; holdDays: HoldDays; lastRequest: LastRequest | null; payouts: Payout[] };
}

export default function PayoutSettings({ inputCls }: { inputCls: string }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [account, setAccount] = useState<Account | null>(null);
  const [balance, setBalance] = useState<Balance | null>(null);
  const [holdDays, setHoldDays] = useState<HoldDays>({ pix: 8, card: 30 });
  const [lastRequest, setLastRequest] = useState<LastRequest | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState({ holderName: "", documentType: "cpf" as DocumentType, document: "", pixKeyType: "cpf" as PixKeyType, pixKey: "", acceptedTerms: false });

  const load = useCallback(() => fetchPayouts().then((data) => {
    setAccount(data.account);
    setBalance(data.balance);
    setHoldDays(data.holdDays);
    setLastRequest(data.lastRequest);
    setPayouts(data.payouts ?? []);
    setEditing(!data.account);
  }).catch((error: unknown) => {
    setLoadError(error instanceof Error ? error.message : "Não foi possível carregar seus recebimentos.");
  }).finally(() => setLoading(false)), []);

  useEffect(() => { void load(); }, [load]);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const docValid = form.documentType === "cpf" ? isValidCpf(form.document) : isValidCnpj(form.document);
    if (form.holderName.trim().length < 3) return setFormError("Informe o nome completo do titular.");
    if (!docValid) return setFormError(form.documentType === "cpf" ? "CPF inválido." : "CNPJ inválido.");
    if (!normalizePixKey(form.pixKeyType, form.pixKey)) return setFormError("Chave Pix inválida para o tipo escolhido.");
    if (!form.acceptedTerms) return setFormError("Confirme que a conta é sua para continuar.");

    setSaving(true);
    try {
      const response = await fetch("/api/developer/payouts", { method: "PUT", headers: await authHeaders(), body: JSON.stringify(form) });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Não foi possível salvar.");
      setAccount(data.account);
      setEditing(false);
      setForm((current) => ({ ...current, document: "", pixKey: "", acceptedTerms: false }));
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  };

  const requestPayout = async () => {
    setRequestError(null);
    setRequesting(true);
    try {
      const response = await fetch("/api/developer/payouts", { method: "POST", headers: await authHeaders() });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? "Não foi possível pedir o saque.");
      await load();
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "Não foi possível pedir o saque.");
    } finally {
      setRequesting(false);
    }
  };

  if (loading) return <p className="text-sm text-foreground/60">Carregando recebimentos...</p>;
  if (loadError) {
    return (
      <div className="flex items-center gap-3 rounded-xl bg-red-500/10 p-4 text-sm text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0" /> {loadError}
        <button type="button" onClick={() => { setLoading(true); setLoadError(null); void load(); }} className="ml-auto font-medium underline">Tentar de novo</button>
      </div>
    );
  }

  const openRequest = lastRequest?.status === "requested" ? lastRequest : null;
  const available = balance?.availableCents ?? 0;
  const payoutHint = openRequest
    ? `Você pediu ${brl(openRequest.amountCents)} em ${date(openRequest.createdAt)}. A equipe vai enviar o Pix e você recebe um aviso aqui no site.`
    : account?.status !== "verified"
      ? "Cadastre sua conta Pix e espere a aprovação para pedir o saque."
      : available <= 0
        ? "Quando uma venda for liberada, você pode pedir o saque aqui."
        : "O saque é de todo o saldo disponível, por Pix, para a conta aprovada.";
  const status = account ? STATUS[account.status] : null;

  return (
    <section className="space-y-10">
      <div>
        <h2 className="text-lg font-semibold">Recebimentos</h2>
        <p className="mt-1 text-sm text-foreground/65">
          A Susanoo recebe o pagamento do cliente e repassa a sua parte por Pix. Cada venda é liberada {holdDays.pix} dias depois se foi paga por Pix, ou {holdDays.card} dias se foi no cartão, por causa de estornos e contestações.
        </p>
      </div>

      {balance && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Disponível para saque", balance.availableCents, true],
            ["Em retenção", balance.onHoldCents, false],
            ["Já recebido", balance.paidOutCents, false],
            [`Total vendido (${balance.salesCount} ${balance.salesCount === 1 ? "venda" : "vendas"})`, balance.totalSalesCents, false],
          ].map(([label, cents, highlight]) => (
            <div key={label as string} className={`rounded-xl p-4 ring-1 ${highlight ? "bg-accent/10 ring-accent/30" : "bg-foreground/[0.03] ring-surface-border"}`}>
              <p className="text-xs text-foreground/60">{label as string}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{brl(cents as number)}</p>
            </div>
          ))}
        </div>
      )}
      <div className="-mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 ring-1 ring-surface-border">
        <div className="min-w-0 flex-1 basis-64">
          <h3 className="font-semibold">{openRequest ? "Saque em andamento" : "Sacar"}</h3>
          <p className="mt-1 text-sm text-foreground/65">{payoutHint}</p>
          {lastRequest?.status === "rejected" && <p className="mt-2 text-sm text-red-300">Seu último pedido foi recusado. Motivo: {lastRequest.reviewNote}</p>}
          {requestError && <p role="alert" className="mt-2 text-sm text-red-300">{requestError}</p>}
        </div>
        {!openRequest && (
          <button type="button" onClick={() => void requestPayout()} disabled={requesting || available <= 0 || account?.status !== "verified"} className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-white disabled:opacity-50">
            {requesting ? "Enviando..." : available > 0 ? `Solicitar saque de ${brl(available)}` : "Solicitar saque"}
          </button>
        )}
      </div>

      {balance && balance.releases.length > 0 && (
        <div>
          <h3 className="mb-3 font-semibold">Próximas liberações</h3>
          <ul className="divide-y divide-surface-border rounded-xl ring-1 ring-surface-border">
            {balance.releases.map((release, index) => (
              <li key={`${release.releaseAt}-${index}`} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <span className="min-w-0 truncate">{release.name ?? "Modelo removido"}<span className="text-foreground/60"> · libera em {date(release.releaseAt)}</span></span>
                <span className="font-medium tabular-nums">{brl(release.cents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-2xl p-5 ring-1 ring-surface-border">
        <div className="mb-5 flex flex-wrap items-center gap-3">
          <Wallet className="h-5 w-5 text-accent" aria-hidden="true" />
          <h3 className="font-semibold">Conta para receber</h3>
          {status && (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${status.cls}`}>
              <status.icon className="h-3.5 w-3.5" /> {status.label}
            </span>
          )}
        </div>

        {account && !editing && (
          <div className="space-y-4">
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-foreground/60">Titular</dt><dd className="font-medium">{account.holderName}</dd></div>
              <div><dt className="text-foreground/60">{account.documentType.toUpperCase()}</dt><dd className="font-medium tabular-nums">{account.documentMasked}</dd></div>
              <div><dt className="text-foreground/60">Chave Pix ({PIX_KEY_LABELS[account.pixKeyType]})</dt><dd className="font-medium">{account.pixKeyMasked}</dd></div>
            </dl>
            {account.status === "pending" && <p className="text-xs text-foreground/60">A equipe confere os dados antes do primeiro repasse.</p>}
            {account.status === "rejected" && account.reviewNote && <p className="text-xs text-red-300">Motivo: {account.reviewNote}</p>}
            <button type="button" onClick={() => setEditing(true)} className="h-9 rounded-lg px-3 text-sm ring-1 ring-surface-border hover:bg-foreground/5">Trocar conta</button>
          </div>
        )}

        {editing && (
          <form onSubmit={save} className="space-y-4" noValidate>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1.5 block text-sm text-foreground/70">Nome completo do titular</span>
                <input className={inputCls} value={form.holderName} onChange={(e) => setForm({ ...form, holderName: e.target.value })} autoComplete="name" maxLength={120} />
              </label>
              <div>
                <span className="mb-1.5 block text-sm text-foreground/70">Tipo de documento</span>
                <SelectMenu ariaLabel="Tipo de documento" value={form.documentType} options={DOC_OPTIONS} onChange={(v) => setForm({ ...form, documentType: v as DocumentType })} />
              </div>
              <label className="block">
                <span className="mb-1.5 block text-sm text-foreground/70">{form.documentType === "cpf" ? "CPF" : "CNPJ"}</span>
                <input className={inputCls} value={form.document} onChange={(e) => setForm({ ...form, document: e.target.value })} inputMode="numeric" maxLength={18} placeholder={form.documentType === "cpf" ? "000.000.000-00" : "00.000.000/0000-00"} />
              </label>
              <div>
                <span className="mb-1.5 block text-sm text-foreground/70">Tipo de chave Pix</span>
                <SelectMenu ariaLabel="Tipo de chave Pix" value={form.pixKeyType} options={PIX_OPTIONS} onChange={(v) => setForm({ ...form, pixKeyType: v as PixKeyType })} />
              </div>
              <label className="block">
                <span className="mb-1.5 block text-sm text-foreground/70">Chave Pix</span>
                <input className={inputCls} value={form.pixKey} onChange={(e) => setForm({ ...form, pixKey: e.target.value })} maxLength={140} />
              </label>
            </div>
            <label className="flex items-start gap-2.5 text-sm text-foreground/75">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]" checked={form.acceptedTerms} onChange={(e) => setForm({ ...form, acceptedTerms: e.target.checked })} />
              Confirmo que a conta Pix é minha, no meu nome ou no da minha empresa, e que os dados estão corretos.
            </label>
            {formError && <p role="alert" className="text-sm text-red-300">{formError}</p>}
            <div className="flex gap-2">
              <button type="submit" disabled={saving} className="h-10 rounded-lg bg-accent px-4 text-sm font-medium text-white disabled:opacity-60">
                {saving ? "Salvando..." : "Salvar conta"}
              </button>
              {account && <button type="button" onClick={() => setEditing(false)} className="h-10 rounded-lg px-4 text-sm ring-1 ring-surface-border">Cancelar</button>}
            </div>
            <p className="text-xs text-foreground/55">Ao trocar a conta, ela volta para análise antes do próximo repasse.</p>
          </form>
        )}
      </div>

      <div>
        <h3 className="mb-3 font-semibold">Repasses recebidos</h3>
        {payouts.length === 0 ? (
          <p className="text-sm text-foreground/60">Nenhum repasse ainda.</p>
        ) : (
          <ul className="divide-y divide-surface-border rounded-xl ring-1 ring-surface-border">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                <span>{date(payout.paidAt)}{payout.reference ? ` · ${payout.reference}` : ""}</span>
                <span className={`font-medium tabular-nums ${payout.status === "reversed" ? "text-foreground/50 line-through" : ""}`}>{brl(payout.amountCents)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
