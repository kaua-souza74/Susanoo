"use client";

import { useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { motion, useMotionTemplate, useScroll, useTransform } from "framer-motion";
import { ArrowDown, ArrowRight, Monitor, Smartphone } from "lucide-react";
import { Accordion } from "@/components/home/Accordion";
import { LitText } from "@/components/home/LitText";
import { ProjectStory } from "@/components/home/ProjectStory";
import { PublicFooter } from "@/components/home/PublicFooter";
import { PlanCards } from "@/components/plans/PlanCards";
import { BrowserFrame, PALETTES, SEGMENTS, SitePreview, siteAddress, type Palette, type Segment, type SiteProps } from "@/components/home/SitePreview";

// Three.js só é carregado no navegador, fora do HTML inicial da home.
const ShaderAnimation = dynamic(
  () => import("@/components/ui/shader-animation").then((m) => m.ShaderAnimation),
  { ssr: false, loading: () => null },
);

const CLIENT_SIGNUP = "/register?role=client";
const heading = "font-display text-4xl font-bold leading-[1] tracking-[-0.035em] text-balance md:text-6xl";

const FAQ = [
  {
    q: "Quanto custa um site?",
    a: "Depende do modelo ou do projeto. Os valores começam em R$ 49,99, pagos uma vez. No site sob medida, o valor final fica definido no plano que você aprova antes de começar.",
  },
  {
    q: "Preciso ter domínio e hospedagem?",
    a: "Não para começar. Você pode assinar um plano mensal, a partir de R$ 39,99, e a Susanoo cuida da hospedagem. No plano Completo, o domínio também está incluído. Sem plano, você recebe os arquivos e hospeda onde preferir.",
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
    q: "Vou ser atendido por uma pessoa?",
    a: "Sim. Uma pessoa entende o que o seu negócio precisa, orienta as escolhas e responde no chat, do pedido até o site no ar.",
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

function Hero({ name, setName }: { name: string; setName: (value: string) => void }) {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const inset = useTransform(scrollYProgress, [0, 0.7], [0, 5]);
  const radius = useTransform(scrollYProgress, [0, 0.7], [0, 48]);
  const clipPath = useMotionTemplate`inset(0% ${inset}% ${inset}% ${inset}% round ${radius}px)`;
  const y = useTransform(scrollYProgress, [0, 1], [0, 160]);
  const opacity = useTransform(scrollYProgress, [0.25, 0.75], [1, 0]);

  return (
    <motion.section ref={ref} style={{ clipPath }} className="relative flex min-h-svh flex-col justify-end overflow-clip bg-black text-white">
      <div className="absolute inset-0 opacity-70"><ShaderAnimation /></div>
      {/* Escurece a base, onde fica o texto, e deixa a animação viva no topo. */}
      <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black via-black/70 to-transparent" aria-hidden="true" />
      <motion.div style={{ y, opacity }} className="relative mx-auto w-full max-w-7xl px-5 pb-10 pt-28 md:px-8 md:pb-16">
        <h1 className="font-display text-[clamp(2rem,9.6vw,8.5rem)] font-bold leading-[0.94] tracking-[-0.04em]">
          <span className="hero-line"><span>Seu negócio no ar.</span></span>
          <span className="hero-line"><span style={{ "--d": "90ms" } as CSSProperties}>Você vendo tudo.</span></span>
        </h1>
        <div className="hero-fade mt-8 grid grid-cols-1 gap-8 md:mt-12 md:grid-cols-[1fr_1.1fr] md:items-end" style={{ "--d": "320ms" } as CSSProperties}>
          <p className="max-w-md text-lg leading-relaxed text-white/80">
            Escolha um modelo pronto ou peça um site sob medida. Uma pessoa de verdade orienta você em cada etapa, e o painel mostra tudo.
          </p>
          <form onSubmit={(event) => { event.preventDefault(); document.getElementById("monte")?.scrollIntoView({ behavior: "smooth" }); }}>
            <label htmlFor="hero-name" className="mb-3 block font-medium">Como se chama o seu negócio?</label>
            <div className="flex h-16 items-center rounded-full bg-white pl-5 pr-2 text-black md:pl-6 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-white">
              <input id="hero-name" value={name} maxLength={28} autoComplete="organization" onChange={(event) => setName(event.target.value)} placeholder="Digite o nome" className="h-full min-w-0 flex-1 bg-transparent text-lg font-medium outline-none placeholder:text-black/55" />
              <button type="submit" className="inline-flex h-12 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-black px-5 text-sm font-semibold text-white transition-transform duration-150 active:scale-[0.97] md:text-base">
                Ver prévia <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </motion.div>
    </motion.section>
  );
}

function Builder({ name, setName, segment, setSegment, palette, setPalette }: SiteProps & {
  setName: (value: string) => void; setSegment: (value: Segment) => void; setPalette: (value: Palette) => void;
}) {
  const [phone, setPhone] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 0.25"] });
  const rotateX = useTransform(scrollYProgress, [0, 1], [26, 0]);
  const scale = useTransform(scrollYProgress, [0, 1], [0.88, 1]);
  const choice = "cursor-pointer rounded-full text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent h-11 px-4";

  return (
    <section id="monte" className="scroll-mt-4 px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <h2 className={`${heading} max-w-3xl`}>Imagine o seu. Mexa à vontade.</h2>
          <p className="max-w-xs text-foreground/70">Esta é uma prévia de exemplo. O site de verdade é feito com o seu conteúdo.</p>
        </div>

        <div className="mt-10 grid gap-8 lg:grid-cols-[17rem_1fr] lg:gap-12">
          <div className="flex flex-col gap-7">
            <div>
              <label htmlFor="builder-name" className="mb-2 block text-sm font-medium text-foreground/70">Nome</label>
              <input id="builder-name" value={name} maxLength={28} onChange={(event) => setName(event.target.value)} placeholder={SEGMENTS[segment].fallback} className="h-12 w-full border-b-2 border-foreground/25 bg-transparent font-display text-2xl font-bold outline-none transition-colors duration-150 placeholder:text-foreground/55 focus:border-foreground" />
            </div>
            <fieldset>
              <legend className="mb-3 text-sm font-medium text-foreground/70">Tipo de negócio</legend>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(SEGMENTS) as Segment[]).map((key) => (
                  <button key={key} type="button" aria-pressed={segment === key} onClick={() => setSegment(key)} className={`${choice} border border-surface-border aria-pressed:bg-foreground aria-pressed:text-background`}>
                    {SEGMENTS[key].label}
                  </button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-3 text-sm font-medium text-foreground/70">Cor</legend>
              <div className="flex gap-4">
                {(Object.keys(PALETTES) as Palette[]).map((key) => (
                  <button key={key} type="button" aria-label={PALETTES[key].label} aria-pressed={palette === key} onClick={() => setPalette(key)} style={{ backgroundColor: PALETTES[key].main }} className="h-11 w-11 cursor-pointer rounded-full outline-2 outline-offset-3 outline-transparent transition-[outline-color,transform] duration-150 active:scale-95 aria-pressed:outline-foreground focus-visible:outline-accent" />
                ))}
              </div>
            </fieldset>
            <div className="hidden gap-1 md:flex" role="group" aria-label="Tamanho da tela">
              {([[false, "Computador", Monitor], [true, "Celular", Smartphone]] as const).map(([value, label, Icon]) => (
                <button key={label} type="button" aria-pressed={phone === value} onClick={() => setPhone(value)} className={`${choice} inline-flex items-center gap-2 text-foreground/65 hover:text-foreground aria-pressed:bg-foreground/10 aria-pressed:text-foreground`}>
                  <Icon className="h-4 w-4" aria-hidden="true" /> {label}
                </button>
              ))}
            </div>
          </div>

          <div ref={ref} className="relative" style={{ perspective: 1400 }}>
            <motion.div style={{ rotateX, scale, transformOrigin: "50% 100%" }}>
              {/* No celular a prévia é sempre o celular; no computador dá para alternar. */}
              <motion.div key={phone ? "phone" : "phone-mobile"} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className={`${phone ? "" : "md:hidden"} mx-auto aspect-[9/17] w-full max-w-[16rem] overflow-hidden rounded-[2.5rem] border-8 border-[#2a2a31] bg-white sm:max-w-[18rem]`}>
                <SitePreview name={name} segment={segment} palette={palette} phone />
              </motion.div>
              {!phone && (
                <motion.div key="desktop" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.25 }} className="hidden md:block">
                  <BrowserFrame address={siteAddress(name)}><SitePreview name={name} segment={segment} palette={palette} /></BrowserFrame>
                </motion.div>
              )}
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}

const PATHS = [
  { title: "Modelo pronto", text: "Um site já desenhado. Você troca textos, fotos e cores e publica mais rápido.", cta: "Ver modelos", href: "/modelos" },
  { title: "Sob medida", text: "Você conta o objetivo e recebe um plano com prazo e investimento. Prazo mínimo de 7 dias.", cta: "Pedir orçamento", href: CLIENT_SIGNUP },
] as const;

function Paths(site: SiteProps) {
  const [active, setActive] = useState(0);
  return (
    <section className="px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-7xl">
        <h2 className={`${heading} max-w-3xl`}>Dois caminhos, os dois a partir de R$ 49,99.</h2>
        <div className={`mt-12 grid gap-4 transition-[grid-template-columns] duration-500 ease-[cubic-bezier(0.77,0,0.175,1)] ${active === 0 ? "md:grid-cols-[1.6fr_1fr]" : "md:grid-cols-[1fr_1.6fr]"}`}>
          {PATHS.map((path, index) => (
            <article
              key={path.title}
              onPointerEnter={(event) => { if (event.pointerType === "mouse") setActive(index); }}
              onFocus={() => setActive(index)}
              className={`flex min-w-0 flex-col overflow-hidden rounded-3xl ${index === 0 ? "bg-[#7c3aed] text-white" : "bg-foreground text-background"}`}
            >
              <div className="p-7 md:min-h-80 md:p-10">
                <h3 className="font-display text-3xl font-bold tracking-[-0.03em] md:text-5xl">{path.title}</h3>
                <p className="mt-4 max-w-sm leading-relaxed opacity-85">{path.text}</p>
                <Link href={path.href} className="group mt-6 inline-flex items-center gap-2 font-semibold underline decoration-2 underline-offset-8">
                  {path.cta} <ArrowRight className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
                </Link>
              </div>
              <div className="relative mt-auto h-56 md:h-80" aria-hidden="true">
                <div className="absolute left-7 top-2 w-[40rem] md:left-10 md:w-[44rem]">
                  <BrowserFrame address={index === 0 ? siteAddress(site.name) : "rascunho"}><SitePreview {...site} wireframe={index === 1} /></BrowserFrame>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  const [name, setName] = useState("");
  const [segment, setSegment] = useState<Segment>("cafe");
  const [palette, setPalette] = useState<Palette>("vermelho");
  const site = { name, segment, palette };

  return (
    <main className="relative bg-background text-foreground selection:bg-accent selection:text-white">
      <Hero name={name} setName={setName} />
      <Builder {...site} setName={setName} setSegment={setSegment} setPalette={setPalette} />
      <ProjectStory {...site} />

      <section className="px-5 py-28 md:px-8 md:py-44">
        <LitText
          className="mx-auto max-w-5xl font-display text-3xl font-bold leading-[1.15] tracking-[-0.03em] md:text-6xl md:leading-[1.08]"
          text="Aqui, quem orienta você é gente. Você só paga depois de aprovar o que vai ser feito. O pagamento passa pelo Mercado Pago, no Pix ou no cartão. Você revisa antes de publicar e tem 7 dias de suporte depois da entrega."
        />
      </section>

      <Paths {...site} />

      <section className="px-5 py-20 md:px-8 md:py-28">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <h2 className={`${heading} max-w-3xl`}>Depois de pronto, a gente cuida.</h2>
            <p className="max-w-xs text-foreground/70">Plano mensal opcional, sem fidelidade. <Link href="/planos" className="font-semibold text-foreground underline underline-offset-4">Ver as regras</Link></p>
          </div>
          <div className="mt-12"><PlanCards /></div>
        </div>
      </section>

      <section className="px-5 py-20 md:px-8 md:py-28">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.7fr_1fr]">
          <div>
            <h2 className={heading}>Antes de começar</h2>
            <Link href="/faq" className="mt-6 inline-flex font-semibold underline decoration-2 underline-offset-8">Ver todas as dúvidas</Link>
          </div>
          <Accordion items={FAQ} />
        </div>
      </section>

      <section className="px-5 pb-24 pt-12 md:px-8 md:pb-32">
        <div className="mx-auto max-w-7xl">
          <h2 className="font-display text-[clamp(2.7rem,9vw,8rem)] font-bold leading-[0.96] tracking-[-0.04em] text-balance [overflow-wrap:anywhere]">
            Vamos colocar {name.trim() || "seu negócio"} no ar?
          </h2>
          <div className="mt-10 flex flex-col gap-5 sm:flex-row sm:items-center">
            <Link href={CLIENT_SIGNUP} className="group inline-flex h-14 items-center justify-center gap-2 rounded-full bg-foreground px-8 text-lg font-semibold text-background transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              Quero meu site <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
            <p className="text-foreground/70">Criar conta é grátis.</p>
          </div>
          <p className="mt-16 text-foreground/70">
            Você desenvolve sites? <Link href="/sou-desenvolvedor" className="font-semibold text-foreground underline underline-offset-4">Conheça a rede Susanoo</Link>
          </p>
        </div>
      </section>
      <PublicFooter />
    </main>
  );
}
