"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { addDays, formatCents, formatPlanDate, PLAN_GRACE_DAYS, planState, SITE_PLANS, todayInBrazil, type SitePlan } from "@/lib/site-plans";

type Row = SitePlan & { adjustments: { id: string }[] };
const chat = (message: string) => `/chat?${new URLSearchParams({ message })}`;

/** Plano mensal de cada site do cliente. Sem plano, um convite curto para conhecer. */
export function MyPlanCard({ projects }: { projects: { id: string; name: string }[] }) {
  const [plans, setPlans] = useState<Row[] | null>(null);
  const today = todayInBrazil();

  useEffect(() => {
    let active = true;
    void supabase.from("site_plans").select("*,adjustments:site_plan_adjustments(id)").is("cancelled_at", null)
      .gte("adjustments.done_on", `${todayInBrazil().slice(0, 7)}-01`).then(({ data }) => { if (active && data) setPlans(data as Row[]); });
    return () => { active = false; };
  }, []);

  if (!plans) return null;
  const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? "Seu site";
  if (!plans.length) return (
    <Link href="/planos" className="group flex items-center justify-between gap-4 rounded-xl border border-surface-border px-5 py-4 transition-colors hover:border-foreground/25">
      <span><span className="block text-sm font-medium">Quer a Susanoo cuidando do seu site?</span><span className="mt-0.5 block text-[13px] text-foreground/60">Hospedagem, manutenção e ajustes a partir de {formatCents(SITE_PLANS.no_ar.priceCents)} por mês, sem fidelidade.</span></span>
      <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
  return (
    <ul className="space-y-3">
      {plans.map((plan) => {
        const info = SITE_PLANS[plan.plan];
        const state = planState(plan, today);
        const site = nameOf(plan.project_id);
        return (
          <li key={plan.id} className="rounded-xl border border-surface-border px-5 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Plano {info.name} · {site}</p>
                <p className={`mt-1 text-[13px] ${state === "ok" ? "text-foreground/60" : "text-amber-500"}`}>
                  {state === "ok" ? `Pago até ${formatPlanDate(plan.paid_until)}.`
                    : state === "grace" ? `Venceu em ${formatPlanDate(plan.paid_until)}. Pague até ${formatPlanDate(addDays(plan.paid_until, PLAN_GRACE_DAYS))} para continuar no ar.`
                    : state === "overdue" ? "A mensalidade está em aberto. Fale com a equipe para o site não sair do ar."
                    : "O site está temporariamente fora do ar. Ele volta quando o pagamento for confirmado."}
                  {info.adjustments ? ` Ajustes deste mês: ${plan.adjustments.length} de ${info.adjustments}.` : ""}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {state !== "ok" && <Link href={chat(`Quero pagar a mensalidade do site ${site}.`)} className="inline-flex h-9 items-center rounded-lg bg-foreground px-3 text-[13px] font-medium text-background">Pagar</Link>}
                {state === "ok" && plan.adjustments.length < info.adjustments && <Link href={chat(`Quero pedir um ajuste no site ${site}: `)} className="inline-flex h-9 items-center rounded-lg bg-foreground px-3 text-[13px] font-medium text-background">Pedir ajuste</Link>}
                <Link href={chat(`Quero mudar ou cancelar o plano ${info.name} do site ${site}.`)} className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] ring-1 ring-surface-border hover:bg-foreground/5">Mudar ou cancelar</Link>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
