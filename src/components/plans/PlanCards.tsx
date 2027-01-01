import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { RECOMMENDED_PLAN, SITE_PLAN_IDS, SITE_PLANS, type SitePlanId } from "@/lib/site-plans";

/** Abre o chat de suporte com o pedido já escrito: a pessoa só confere e envia. */
export function planChatHref(plan: SitePlanId, site?: string) {
  const message = `Quero assinar o plano ${SITE_PLANS[plan].name}${site ? ` para o site ${site}` : ""}.`;
  return `/chat?${new URLSearchParams({ message })}`;
}

export function PlanCards({ site }: { site?: string }) {
  return (
    <ul className="grid gap-4 md:grid-cols-3">
      {SITE_PLAN_IDS.map((id) => {
        const plan = SITE_PLANS[id];
        const featured = id === RECOMMENDED_PLAN;
        const [reais, cents] = (plan.priceCents / 100).toFixed(2).split(".");
        return (
          <li key={id} className={`flex flex-col rounded-3xl p-7 md:p-8 ${featured ? "bg-[#7c3aed] text-white" : "border border-surface-border"}`}>
            <h3 className="flex items-center justify-between gap-3 font-display text-2xl font-bold tracking-[-0.02em]">
              {plan.name}
              {featured ? <span className="rounded-full bg-white/20 px-3 py-1 font-sans text-xs font-semibold tracking-normal">Recomendado</span> : null}
            </h3>
            <p className={`mt-2 min-h-12 text-[15px] leading-relaxed ${featured ? "text-white/85" : "text-foreground/70"}`}>{plan.pitch}</p>
            <p className="mt-6 flex items-baseline gap-1">
              <span className="text-lg font-semibold">R$</span>
              <span className="font-display text-5xl font-bold tracking-[-0.04em] tabular-nums">{reais},{cents}</span>
              <span className={featured ? "text-white/85" : "text-foreground/70"}>por mês</span>
            </p>
            <ul className="mt-7 space-y-3 text-[15px]">
              {plan.includes.map((item) => <li key={item} className="flex gap-3"><Check className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{item}</li>)}
            </ul>
            <div className="mt-auto pt-8">
              <Link href={planChatHref(id, site)} className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full font-semibold transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${featured ? "bg-white text-black" : "bg-foreground text-background"}`}>
                Quero o {plan.name} <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
