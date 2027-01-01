import type { Metadata } from "next";
import Link from "next/link";
import { BackButton } from "@/components/BackButton";
import { Accordion } from "@/components/home/Accordion";
import { PublicFooter } from "@/components/home/PublicFooter";
import { PlanCards } from "@/components/plans/PlanCards";
import { PLAN_GRACE_DAYS, WITHDRAWAL_DAYS } from "@/lib/site-plans";

export const metadata: Metadata = {
  title: "Planos mensais | Susanoo",
  description: "Hospedagem, manutenção e ajustes do seu site a partir de R$ 39,99 por mês, sem fidelidade.",
  alternates: { canonical: "/planos" },
};

const RULES = [
  { q: "O plano é obrigatório?", a: "Não. O site é pago uma vez e é seu. Sem plano, você recebe os arquivos e coloca o site na hospedagem que preferir, por sua conta." },
  { q: "Tem fidelidade ou multa para cancelar?", a: "Não. Você cancela quando quiser e o site segue no ar até o fim do mês já pago. No plano Completo, se você sair antes de 12 meses, paga só a parte do domínio que a Susanoo adiantou e ainda não foi coberta. Um domínio .com.br custa cerca de R$ 40 por ano, então esse acerto é sempre menor que isso." },
  { q: `E se eu me arrepender nos primeiros ${WITHDRAWAL_DAYS} dias?`, a: `Nos primeiros ${WITHDRAWAL_DAYS} dias da contratação, você pode desistir e recebe tudo de volta, sem precisar explicar o motivo.` },
  { q: "O que conta como um ajuste?", a: "Trocar um texto, uma foto ou uma cor. Uma página ou função nova é orçamento à parte, combinado antes de fazer. Os ajustes não usados não passam para o mês seguinte." },
  { q: "E se o site tiver um erro?", a: "Erro nosso não conta como ajuste e corrigimos de graça." },
  { q: "O que acontece se eu atrasar?", a: `Avisamos e você tem ${PLAN_GRACE_DAYS} dias de tolerância. Depois disso, o site fica temporariamente indisponível. Nada é apagado: ele volta quando o pagamento for confirmado.` },
  { q: "O domínio é meu?", a: "Sim. Ele é registrado no seu nome, com o seu CPF ou CNPJ, mesmo quando a Susanoo paga. Se você sair, o endereço continua sendo seu." },
  { q: "Como eu pago?", a: "Por Pix, combinado com a equipe no chat de suporte. Ainda não há cobrança automática no cartão." },
] as const;

export default function PlansPage() {
  return (
    <main className="min-h-screen bg-background text-foreground selection:bg-accent selection:text-white">
      <div className="mx-auto max-w-7xl px-5 pb-28 pt-24 md:px-8 md:pt-28">
        <BackButton />
        <h1 className="mt-10 max-w-4xl font-display text-5xl font-bold leading-[0.96] tracking-[-0.04em] text-balance md:text-8xl">Seu site no ar, com alguém cuidando.</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-foreground/70">O plano mensal é opcional e separado do preço do site, que você paga uma vez só.</p>
        <div className="mt-12"><PlanCards /></div>
        <section className="mt-24 grid gap-8 lg:grid-cols-[0.45fr_1fr]">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-[-0.03em] md:text-4xl">As regras, sem letra miúda</h2>
            <Link href="/termos" className="mt-5 inline-flex font-semibold underline decoration-2 underline-offset-8">Ler os termos completos</Link>
          </div>
          <Accordion items={RULES} />
        </section>
      </div>
      <PublicFooter />
    </main>
  );
}
