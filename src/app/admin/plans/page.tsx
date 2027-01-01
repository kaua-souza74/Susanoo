"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageSquareText, Plus } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { SelectMenu } from "@/components/ui/select-menu";
import {
  addDays, domainBalanceCents, formatCents, formatPlanDate, PLAN_GRACE_DAYS, planState, SITE_PLAN_IDS, SITE_PLANS, todayInBrazil,
  type PlanState, type SitePlan,
} from "@/lib/site-plans";

type PlanRow = SitePlan & {
  client_name: string;
  project: { name: string; deploy_url: string | null } | null;
  payments: { id: string; amount_cents: number; months: number; paid_on: string; created_at: string }[];
  adjustments: { id: string; description: string; done_on: string }[];
};
type Available = { id: string; name: string; client_name: string };
type Act = (id: string, body: Record<string, unknown>, done: string) => Promise<boolean>;

const STATE: Record<PlanState, { label: string; cls: string }> = {
  ok: { label: "Em dia", cls: "bg-emerald-500/10 text-emerald-400" },
  grace: { label: "Na tolerância", cls: "bg-amber-500/10 text-amber-300" },
  overdue: { label: "Atrasado", cls: "bg-red-500/10 text-red-400" },
  off_air: { label: "Fora do ar", cls: "bg-red-500/10 text-red-400" },
  cancelled: { label: "Cancelado", cls: "bg-foreground/[0.06] text-foreground/55" },
};
const ORDER: PlanState[] = ["overdue", "grace", "off_air", "ok", "cancelled"];
const PLAN_OPTIONS = SITE_PLAN_IDS.map((id) => ({ value: id, label: `${SITE_PLANS[id].name}, ${formatCents(SITE_PLANS[id].priceCents)}` }));
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: i ? `${i + 1} meses` : "1 mês" }));
const ghost = "h-9 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5 disabled:opacity-50";
const primary = "h-9 rounded-lg bg-accent px-4 text-[13px] font-semibold text-white disabled:opacity-50";

export default function AdminPlansPage() {
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [available, setAvailable] = useState<Available[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const today = todayInBrazil();

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/plans", { cache: "no-store" }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok || !json) { setError(json?.error || "Não foi possível carregar os planos."); setPlans((current) => current ?? []); return; }
    setPlans(json.plans); setAvailable(json.available);
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  const send = async (url: string, method: string, body: unknown, done: string) => {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { setError(json.error || "Não foi possível salvar."); return false; }
      setNotice(json.domain_balance_cents ? `${done} Falta acertar ${formatCents(json.domain_balance_cents)} do domínio.` : done);
      await load();
      return true;
    } catch { setError("Sem conexão. Tente de novo."); return false; }
    finally { setBusy(false); }
  };
  const act: Act = (id, body, done) => send(`/api/admin/plans/${id}`, "PATCH", body, done);

  const sorted = [...(plans ?? [])].sort((a, b) => ORDER.indexOf(planState(a, today)) - ORDER.indexOf(planState(b, today)) || a.paid_until.localeCompare(b.paid_until));
  const active = sorted.filter((plan) => !plan.cancelled_at);
  const late = active.filter((plan) => planState(plan, today) !== "ok");

  return (
    <div className="custom-scrollbar flex-1 overflow-y-auto bg-background px-4 py-6 text-foreground sm:px-8">
      <div className="mx-auto w-full max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Planos mensais</h1>
            <p className="mt-1 max-w-xl text-sm text-foreground/60">A cobrança é por Pix, combinada no chat. Registre aqui cada pagamento que cair na conta.</p>
          </div>
          <button type="button" onClick={() => setCreating(true)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-white"><Plus className="h-4 w-4" /> Novo plano</button>
        </div>

        <dl className="mt-6 grid grid-cols-3 divide-x divide-surface-border rounded-2xl ring-1 ring-surface-border">
          {[["Ativos", active.length], ["Por mês", formatCents(active.reduce((sum, plan) => sum + plan.price_cents, 0))], ["Precisam de atenção", late.length]].map(([label, value]) => (
            <div key={label} className="px-3 py-4 sm:px-5"><dt className="text-xs text-foreground/60">{label}</dt><dd className="mt-1 text-[15px] font-semibold tabular-nums sm:text-2xl">{value}</dd></div>
          ))}
        </dl>

        {error && <p role="alert" className="mt-4 rounded-xl border border-red-500/30 p-3 text-sm text-red-400">{error}</p>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-emerald-500/30 p-3 text-sm text-emerald-400">{notice}</p>}
        {creating && <NewPlan available={available} today={today} busy={busy} onCancel={() => setCreating(false)} onCreate={async (body) => { if (await send("/api/admin/plans", "POST", body, "Plano criado e primeiro mês registrado.")) setCreating(false); }} />}

        {plans === null ? <p className="mt-10 flex items-center gap-2 text-sm text-foreground/50"><Loader2 className="h-4 w-4 animate-spin" /> Carregando planos…</p>
          : sorted.length === 0 ? <p className="mt-10 text-sm text-foreground/55">Nenhum plano ainda. Quando um cliente pagar o primeiro Pix, crie o plano dele aqui.</p>
          : <ul className="mt-6 space-y-3">{sorted.map((plan) => <PlanItem key={plan.id} plan={plan} today={today} busy={busy} act={act} />)}</ul>}
      </div>
    </div>
  );
}

function NewPlan({ available, today, busy, onCancel, onCreate }: { available: Available[]; today: string; busy: boolean; onCancel: () => void; onCreate: (body: unknown) => void }) {
  const [project, setProject] = useState("");
  const [plan, setPlan] = useState<string>("cuidado");
  const [paidOn, setPaidOn] = useState(today);
  return (
    <section className="mt-4 rounded-2xl bg-surface p-5 ring-1 ring-surface-border">
      <h2 className="font-semibold">Novo plano</h2>
      <p className="mt-1 text-[13px] text-foreground/60">Crie depois que o primeiro Pix cair: ele já conta como o primeiro mês.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div><p className="mb-1.5 text-[13px] font-medium">Projeto</p><SelectMenu value={project} onChange={setProject} options={available.map((item) => ({ value: item.id, label: item.name, hint: item.client_name }))} placeholder="Escolha o projeto" ariaLabel="Projeto" /></div>
        <div><p className="mb-1.5 text-[13px] font-medium">Plano</p><SelectMenu value={plan} onChange={setPlan} options={PLAN_OPTIONS} ariaLabel="Plano" /></div>
        <div><p className="mb-1.5 text-[13px] font-medium">Dia do pagamento</p><DatePicker value={paidOn} onChange={setPaidOn} placement="bottom" /></div>
      </div>
      <div className="mt-4 flex gap-2">
        <button type="button" disabled={busy || !project} onClick={() => onCreate({ project_id: project, plan, paid_on: paidOn })} className={primary}>Criar plano</button>
        <button type="button" onClick={onCancel} className={ghost}>Cancelar</button>
      </div>
    </section>
  );
}

function PlanItem({ plan, today, busy, act }: { plan: PlanRow; today: string; busy: boolean; act: Act }) {
  const [panel, setPanel] = useState<"payment" | "adjustment" | "more" | "cancel" | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [months, setMonths] = useState("1");
  const [text, setText] = useState("");
  const [domainCost, setDomainCost] = useState(plan.domain_cost_cents ? (plan.domain_cost_cents / 100).toFixed(2).replace(".", ",") : "");
  const [domainDate, setDomainDate] = useState(plan.domain_paid_on ?? today);
  const state = planState(plan, today);
  const info = SITE_PLANS[plan.plan];
  const balance = domainBalanceCents(plan, today);
  const lastPayment = [...plan.payments].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const toggle = (next: typeof panel) => setPanel((current) => (current === next ? null : next));
  const run = async (body: Record<string, unknown>, done: string) => { if (await act(plan.id, body, done)) { setPanel(null); setText(""); } };

  return (
    <li className={`rounded-2xl bg-surface p-5 ring-1 ring-surface-border ${plan.cancelled_at ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{plan.project?.name ?? "Projeto removido"}</p>
          <p className="mt-0.5 text-[13px] text-foreground/60">{plan.client_name} · {info.name}, {formatCents(plan.price_cents)} por mês</p>
        </div>
        <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATE[state].cls}`}>{STATE[state].label}</span>
      </div>
      <p className="mt-3 text-[13px] text-foreground/75">
        {state === "grace" ? `Venceu em ${formatPlanDate(plan.paid_until)}. A tolerância vai até ${formatPlanDate(addDays(plan.paid_until, PLAN_GRACE_DAYS))}.`
          : state === "overdue" ? `Venceu em ${formatPlanDate(plan.paid_until)} e a tolerância acabou. Você pode tirar o site do ar.`
          : `Pago até ${formatPlanDate(plan.paid_until)}.`}
        {info.adjustments > 0 && !plan.cancelled_at ? ` Ajustes deste mês: ${plan.adjustments.length} de ${info.adjustments}.` : ""}
      </p>

      {!plan.cancelled_at && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => toggle("payment")} aria-expanded={panel === "payment"} className={primary}>Registrar Pix</button>
          {info.adjustments > 0 && <button type="button" disabled={busy} onClick={() => toggle("adjustment")} aria-expanded={panel === "adjustment"} className={ghost}>Registrar ajuste</button>}
          <button type="button" disabled={busy} onClick={() => void run({ action: "remind" }, "Cliente avisado.")} className={`${ghost} inline-flex items-center gap-1.5`}><MessageSquareText className="h-3.5 w-3.5" /> Avisar cliente</button>
          {state === "overdue" && <button type="button" disabled={busy} onClick={() => void run({ action: "off_air", value: true }, "Marcado como fora do ar. Agora desligue o site na hospedagem.")} className={`${ghost} text-red-400`}>Tirar do ar</button>}
          {state === "off_air" && <button type="button" disabled={busy} onClick={() => void run({ action: "off_air", value: false }, "Marcado como no ar. Religue o site na hospedagem.")} className={ghost}>Voltar ao ar</button>}
          <button type="button" disabled={busy} onClick={() => toggle("more")} aria-expanded={panel === "more"} className={ghost}>Mais opções</button>
        </div>
      )}

      {panel === "payment" && (
        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-surface-border pt-4">
          <div className="w-52"><p className="mb-1.5 text-[13px] font-medium">Dia do pagamento</p><DatePicker value={paidOn} onChange={setPaidOn} placement="bottom" /></div>
          <div className="w-36"><p className="mb-1.5 text-[13px] font-medium">Meses pagos</p><SelectMenu value={months} onChange={setMonths} options={MONTH_OPTIONS} searchable={false} ariaLabel="Meses pagos" /></div>
          <button type="button" disabled={busy} onClick={() => void run({ action: "payment", paid_on: paidOn, months: Number(months) }, "Pagamento registrado.")} className={primary}>Salvar {formatCents(plan.price_cents * Number(months))}</button>
        </div>
      )}
      {panel === "adjustment" && (
        <form onSubmit={(event) => { event.preventDefault(); void run({ action: "adjustment", description: text }, "Ajuste registrado."); }} className="mt-4 border-t border-surface-border pt-4">
          <label className="text-[13px] font-medium" htmlFor={`adj-${plan.id}`}>O que foi ajustado?</label>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <input id={`adj-${plan.id}`} value={text} onChange={(event) => setText(event.target.value.slice(0, 300))} placeholder="Ex.: trocou o horário de atendimento" className="field-input h-9 min-w-56 flex-1" />
            <button type="submit" disabled={busy || text.trim().length < 3} className={primary}>Salvar</button>
          </div>
          <p className="mt-2 text-xs text-foreground/50">Correção de erro nosso não entra aqui: ela é de graça.</p>
          {plan.adjustments.length > 0 && <ul className="mt-3 space-y-1 text-[13px] text-foreground/65">{plan.adjustments.map((item) => <li key={item.id}>{formatPlanDate(item.done_on)}: {item.description}</li>)}</ul>}
        </form>
      )}
      {panel === "more" && (
        <div className="mt-4 space-y-5 border-t border-surface-border pt-4">
          <div className="w-64"><p className="mb-1.5 text-[13px] font-medium">Trocar de plano</p><SelectMenu value={plan.plan} onChange={(value) => { if (value !== plan.plan) void run({ action: "change_plan", plan: value }, "Plano trocado."); }} options={PLAN_OPTIONS} ariaLabel="Trocar de plano" /></div>
          <div>
            <p className="text-[13px] font-medium">Domínio pago pela Susanoo</p>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <input value={domainCost} onChange={(event) => setDomainCost(event.target.value)} inputMode="decimal" placeholder="Valor, ex.: 40,00" aria-label="Valor do domínio" className="field-input h-9 w-40" />
              <div className="w-52"><DatePicker value={domainDate} onChange={setDomainDate} placement="bottom" /></div>
              <button type="button" disabled={busy || !/^\d{1,3}([.,]\d{1,2})?$/.test(domainCost.trim())} onClick={() => void run({ action: "domain", cost_cents: Math.round(Number(domainCost.trim().replace(",", ".")) * 100), paid_on: domainDate }, "Domínio registrado.")} className={ghost}>Salvar</button>
            </div>
            <p className="mt-1.5 text-xs text-foreground/50">Se o cliente sair antes de 12 meses, o acerto é proporcional.{balance ? ` Hoje seria ${formatCents(balance)}.` : ""}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {lastPayment && <button type="button" disabled={busy} onClick={() => void run({ action: "undo_payment" }, "Último pagamento desfeito.")} className={ghost}>Desfazer Pix de {formatPlanDate(lastPayment.paid_on)}</button>}
            <button type="button" onClick={() => setPanel("cancel")} className={`${ghost} text-red-400`}>Cancelar plano</button>
          </div>
        </div>
      )}
      {panel === "cancel" && (
        <div className="mt-4 border-t border-surface-border pt-4">
          <p className="text-sm">Cancelar o plano de {plan.client_name}? {balance ? `O cliente ainda deve ${formatCents(balance)} do domínio.` : "Não há nada a cobrar."}</p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy} onClick={() => void run({ action: "cancel" }, "Plano cancelado e cliente avisado.")} className="h-9 rounded-lg bg-red-500 px-4 text-[13px] font-semibold text-white disabled:opacity-50">Cancelar plano</button>
            <button type="button" onClick={() => setPanel(null)} className={ghost}>Manter</button>
          </div>
        </div>
      )}
    </li>
  );
}
