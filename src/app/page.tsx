"use client";
import { useState, useRef } from "react";
import {
  ArrowRight,
  CreditCard,
  Eye,
  LifeBuoy,
  MessagesSquare,
  LayoutTemplate,
  PencilRuler,
  ChevronDown,
  ChevronUp,
  Code2,
} from "lucide-react";
import { motion, AnimatePresence, useScroll, useTransform } from "framer-motion";
import { Logo } from "@/components/logo";
import Link from "next/link";
import dynamic from "next/dynamic";

// Three.js só é carregado no navegador, fora do HTML inicial da home.
const ShaderAnimation = dynamic(
  () => import("@/components/ui/shader-animation").then((m) => m.ShaderAnimation),
  { ssr: false, loading: () => null },
);

const CLIENT_SIGNUP = "/register?role=client";

const GUARANTEES = [
  { icon: CreditCard, text: "Pix ou cartão, com pagamento processado pelo Mercado Pago" },
  { icon: Eye, text: "Revisão com você antes de publicar" },
  { icon: LifeBuoy, text: "7 dias de suporte após a entrega" },
  { icon: MessagesSquare, text: "Painel com etapas e chat com quem faz seu site" },
] as const;

const STEPS = [
  ["Entendemos o que você precisa", "Objetivo, público e referências."],
  ["Você aprova o plano", "O que será feito, o investimento e o prazo."],
  ["Você acompanha de perto", "Andamento, chat e comentários pelo painel."],
  ["Seu site vai ao ar", "Depois da sua revisão."],
] as const;

const FAQ = [
  {
    q: "Quanto custa um site?",
    a: "Modelos prontos a partir de [R$ ___]. Sites sob medida a partir de [R$ ___], com o valor final definido no plano que você aprova antes de começar.",
  },
  {
    q: "Preciso ter domínio e hospedagem?",
    a: "[Explicar o que a Susanoo faz e o que fica com o cliente.]",
  },
  {
    q: "Como acompanho meu projeto?",
    a: "Depois que o pagamento for confirmado, você acompanha as etapas pelo seu painel. Ali, pode consultar o cronograma, as tarefas e o que já foi concluído.",
  },
  {
    q: "Como posso pagar?",
    a: "Você pode pagar por Pix ou cartão de crédito. A confirmação do Pix libera o projeto automaticamente. As opções disponíveis aparecem no checkout.",
  },
  {
    q: "Como falo com quem está desenvolvendo meu site?",
    a: "Abra o Chat no painel do cliente para conversar com o profissional responsável e tirar dúvidas durante o projeto.",
  },
  {
    q: "Meu site vai aparecer no Google?",
    a: "Podemos estruturar o site com boas práticas de SEO, como títulos claros e informações organizadas. Isso ajuda o Google a entender suas páginas, mas não garante uma posição específica nos resultados.",
  },
] as const;

const primaryButton =
  "group inline-flex items-center justify-center gap-2 rounded-2xl bg-accent px-8 py-4 text-base font-black text-white shadow-[0_20px_40px_-15px_rgba(168,85,247,0.5)] transition-all hover:scale-[1.03] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white md:text-lg";

export default function Home() {
  const targetRef = useRef(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const { scrollYProgress } = useScroll({ target: targetRef, offset: ["start start", "end start"] });
  const opacity = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
  const y = useTransform(scrollYProgress, [0, 0.5], [0, 80]);

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors selection:bg-accent selection:text-white">
      {/* Hero */}
      <section ref={targetRef} className="sticky top-0 z-0 flex h-screen w-full flex-col items-center justify-center overflow-hidden px-4 md:px-6">
        <div className="absolute inset-0 z-0 opacity-40">
          <ShaderAnimation />
        </div>
        {/* Escurece o centro para manter o texto legível sobre a animação. */}
        <div className="pointer-events-none absolute inset-0 z-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.65)_0%,rgba(0,0,0,0.2)_60%,transparent_100%)]" aria-hidden="true" />

        <motion.div style={{ opacity, y }} className="relative z-10 mx-auto w-full max-w-4xl text-center">
          <p className="mb-5 inline-block rounded-full border border-accent/30 bg-accent/10 px-4 py-1.5 text-xs font-black uppercase tracking-[0.2em] text-violet-300">
            Sites para pequenos negócios
          </p>
          <h1 className="mb-6 text-4xl font-black leading-[1.02] tracking-tighter text-white sm:text-5xl md:text-7xl">
            Seu negócio com um site profissional, e você acompanha cada etapa.
          </h1>
          <p className="mx-auto mb-9 max-w-2xl text-base font-semibold leading-relaxed text-white/80 md:text-xl">
            Escolha um modelo pronto ou conte o que você precisa. A Susanoo cuida do site e você acompanha tudo pelo painel.
          </p>
          <div className="flex flex-col items-center gap-4">
            <Link href={CLIENT_SIGNUP} className={primaryButton}>
              Quero meu site <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
            </Link>
            <p className="text-sm font-medium text-white/70">Criar conta é grátis. Você só paga depois de aprovar o que vai ser feito.</p>
            <Link href="/marketplace" className="text-sm font-black text-violet-300 underline-offset-4 hover:underline">
              Ver modelos de site
            </Link>
          </div>
        </motion.div>

        <p className="absolute bottom-8 left-0 right-0 z-10 px-4 text-center text-sm font-medium text-white/70">
          Você desenvolve sites?{" "}
          <Link href="/sou-desenvolvedor" className="font-black text-white underline underline-offset-4 hover:text-violet-300">
            Conheça a rede Susanoo
          </Link>
        </p>
      </section>

      {/* Faixa de garantias */}
      <section className="relative z-10 border-t border-surface-border bg-background px-4 py-10 shadow-[0_-30px_60px_rgba(0,0,0,0.95)] md:px-6 md:py-14">
        <ul className="mx-auto grid max-w-7xl grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {GUARANTEES.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 rounded-2xl border border-surface-border bg-surface/40 p-5">
              <Icon className="h-6 w-6 shrink-0 text-accent" aria-hidden="true" />
              <span className="text-sm font-bold leading-snug text-foreground/85">{text}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Dois jeitos de ter seu site */}
      <section id="como-comecar" className="relative z-10 bg-background px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="mb-10 text-center text-3xl font-black tracking-tighter md:mb-14 md:text-5xl">Escolha como quer começar</h2>
          <div className="grid gap-5 md:grid-cols-2">
            {[
              {
                icon: LayoutTemplate,
                title: "Modelo pronto",
                text: "Um site já desenhado para o seu tipo de negócio. Você troca textos, fotos e cores e publica mais rápido.",
                price: "A partir de [R$ ___]",
                cta: "Ver modelos",
                href: "/marketplace",
              },
              {
                icon: PencilRuler,
                title: "Site sob medida",
                text: "Conte seu objetivo e receba um plano com prazo e investimento antes de começar. Prazo mínimo de 7 dias.",
                price: "A partir de [R$ ___]",
                cta: "Pedir orçamento",
                href: CLIENT_SIGNUP,
              },
            ].map(({ icon: Icon, title, text, price, cta, href }) => (
              <article key={title} className="flex flex-col rounded-[2rem] border border-surface-border bg-surface/30 p-7 md:p-10">
                <Icon className="mb-6 h-10 w-10 text-accent" aria-hidden="true" />
                <h3 className="mb-3 text-2xl font-black tracking-tight md:text-3xl">{title}</h3>
                <p className="mb-6 text-base font-medium leading-relaxed text-foreground/70">{text}</p>
                <p className="mb-8 text-lg font-black text-foreground">{price}</p>
                <Link href={href} className="group mt-auto inline-flex w-fit items-center gap-2 rounded-xl border border-surface-border px-5 py-3 text-sm font-black transition-colors hover:border-accent hover:text-accent">
                  {cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </article>
            ))}
          </div>
          <p className="mt-8 text-center text-sm font-medium text-foreground/65">
            Não sabe qual escolher? Comece pelo pedido sob medida e a gente indica o melhor caminho.
          </p>
        </div>
      </section>

      {/* Como funciona */}
      <section id="como-funciona" className="relative z-10 border-t border-surface-border bg-background px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-6xl">
          <h2 className="mb-10 text-center text-3xl font-black tracking-tighter md:mb-14 md:text-5xl">Do primeiro contato ao site no ar</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(([title, text], index) => (
              <li key={title} className="rounded-[1.75rem] border border-surface-border bg-surface/30 p-6">
                <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-accent/15 text-sm font-black text-accent">{index + 1}</span>
                <h3 className="mb-2 text-lg font-black">{title}</h3>
                <p className="text-sm font-medium text-foreground/65">{text}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 text-center">
            <Link href="/tutorial" className="group inline-flex items-center gap-2 text-sm font-black text-accent hover:opacity-80">
              Ver o passo a passo completo <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </section>

      {/* Para desenvolvedores */}
      <section className="relative z-10 bg-foreground px-4 py-16 text-background md:px-6 md:py-20">
        <div className="mx-auto flex max-w-6xl flex-col gap-8 md:flex-row md:items-center md:justify-between">
          <div>
            <Code2 className="mb-4 h-9 w-9 text-accent" aria-hidden="true" />
            <h2 className="mb-4 text-3xl font-black tracking-tighter md:text-4xl">Você desenvolve sites? Encontre clientes aqui.</h2>
            <ul className="flex flex-col gap-1.5 text-base font-semibold text-background/75 md:flex-row md:gap-6">
              <li>Perfil com portfólio e especialidades</li>
              <li>Pedidos de pequenos negócios pela plataforma</li>
              <li>Etapas e acordos registrados</li>
            </ul>
          </div>
          <div className="flex shrink-0 flex-col items-start gap-3 md:items-end">
            <Link href="/sou-desenvolvedor" className="group inline-flex items-center gap-2 rounded-2xl bg-background px-6 py-4 text-sm font-black text-foreground transition-transform hover:scale-[1.03]">
              Conhecer a rede <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <Link href="/acordo-desenvolvedor" className="text-sm font-bold text-background/70 underline underline-offset-4 hover:text-background">
              Ler o acordo do desenvolvedor
            </Link>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="relative z-10 border-t border-surface-border bg-background px-4 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-4xl">
          <h2 className="mb-12 text-center text-3xl font-black tracking-tighter md:text-5xl">Dúvidas frequentes</h2>
          <div className="mb-10 flex flex-col gap-3.5">
            {FAQ.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`overflow-hidden rounded-2xl border border-surface-border bg-surface/40 transition-all duration-300 ${isOpen ? "shadow-md hover:border-accent/40" : "hover:border-foreground/10"}`}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="flex w-full cursor-pointer items-center justify-between gap-4 p-5 text-left text-sm font-black text-foreground md:text-base"
                  >
                    <span className={isOpen ? "text-accent" : ""}>{item.q}</span>
                    {isOpen ? <ChevronUp className="h-4 w-4 shrink-0 text-accent" /> : <ChevronDown className="h-4 w-4 shrink-0 text-foreground/50" />}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2, ease: "easeInOut" }}>
                        <div className="border-t border-surface-border/50 px-5 pb-5 pt-3.5 text-sm font-medium leading-relaxed text-foreground/70">{item.a}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
          <div className="text-center">
            <Link href="/faq" className="group inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent hover:opacity-80">
              Ver todas as dúvidas <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </div>
        </div>
      </section>

      {/* Chamada final */}
      <section className="relative z-10 border-t border-surface-border bg-background px-4 py-20 text-center md:px-6 md:py-28">
        <h2 className="mb-8 text-3xl font-black tracking-tighter md:text-5xl">Vamos tirar seu site do papel?</h2>
        <Link href={CLIENT_SIGNUP} className={primaryButton}>
          Quero meu site <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </Link>
        <p className="mt-6 text-sm font-medium text-foreground/65">Prefere conversar antes? [canal de contato sem login, ex.: WhatsApp ou e-mail]</p>
      </section>

      {/* Rodapé */}
      <footer className="relative z-10 border-t border-surface-border bg-background px-6 py-16">
        <div className="mx-auto max-w-7xl">
          <div className="mb-12 flex flex-col gap-5">
            <Logo size="lg" />
            <p className="max-w-sm font-semibold text-foreground/65">Tecnologia para pequenos negócios terem presença profissional na internet.</p>
          </div>
          <div className="flex flex-col items-center justify-between gap-6 border-t border-surface-border pt-10 text-center md:flex-row md:text-left">
            <div className="text-[10px] font-black uppercase tracking-[0.4em] text-foreground/50">
              © {new Date().getFullYear()} Susanoo Operações Digitais.
            </div>
            <nav aria-label="Links do rodapé" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-bold text-foreground/60">
              <Link href="/marketplace" className="hover:text-accent">Modelos de site</Link>
              <Link href="/tutorial" className="hover:text-accent">Como funciona</Link>
              <Link href="/sou-desenvolvedor" className="hover:text-accent">Para desenvolvedores</Link>
              <Link href="/faq" className="hover:text-accent">FAQ</Link>
              <Link href="/privacidade" className="hover:text-accent">Privacidade</Link>
              <Link href="/termos" className="hover:text-accent">Termos de serviço</Link>
              <Link href="/acordo-desenvolvedor" className="hover:text-accent">Acordo de desenvolvedor</Link>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
