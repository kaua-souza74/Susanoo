"use client";
import { useState, useRef } from "react";
import { 
  ArrowRight, 
  ArrowDown,
  MessageSquare, 
  Zap, 
  Shield, 
  Rocket,
  Monitor,
  BadgeCheck,
  Quote,
  Star,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Logo } from "@/components/logo";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useScroll, useTransform } from "framer-motion";
import { ShaderAnimation } from "@/components/ui/shader-animation";
import StatsCounter from "@/components/StatsCounter";
import FlipText from "@/components/FlipText";

const EXPERIENCE_PHRASES = [
  "Clareza em cada etapa.",
  "Tecnologia que gera confiança.",
  "Do primeiro contato ao site no ar.",
] as const;

export default function Home() {
  const router = useRouter();
  const targetRef = useRef(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const { scrollYProgress } = useScroll({
    target: targetRef,
    offset: ["start start", "end start"]
  });

  const opacity = useTransform(scrollYProgress, [0, 0.5], [1, 0]);
  const scale = useTransform(scrollYProgress, [0, 0.5], [1, 0.9]);
  const y = useTransform(scrollYProgress, [0, 0.5], [0, 100]);

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors selection:bg-accent selection:text-white">
      {/* Navbar moved to layout.tsx */}

      {/* Hero Section */}
      <section ref={targetRef} className="sticky top-0 h-screen w-full flex flex-col items-center justify-center overflow-hidden z-0 px-4 md:px-6">
        <div className="absolute inset-0 z-0 opacity-40">
           <ShaderAnimation />
        </div>

        <motion.div style={{ opacity, scale, y }} className="relative z-10 w-full max-w-7xl mx-auto text-center">
          

          <motion.h1 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.2 }}
            className="text-4xl sm:text-6xl md:text-8xl lg:text-[10rem] font-black tracking-tighter leading-none mb-6 md:mb-8 uppercase italic"
          >
            SUSANOO
          </motion.h1>

          <motion.p 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.4 }}
            className="max-w-2xl mx-auto text-sm md:text-xl font-bold text-foreground/40 leading-relaxed mb-8 md:mb-10 px-2 md:px-4 italic"
          >
            Você conta o que seu negócio precisa. A Susanoo ajuda a planejar, criar e publicar seu site, com acompanhamento em cada etapa.
          </motion.p>

          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, delay: 0.6 }}
            className="flex flex-col sm:flex-row items-center justify-center gap-4 md:gap-8 relative z-50 px-4"
          >
            <button 
              onClick={() => router.push('/register?role=client')}
              className="w-full sm:w-auto group bg-accent text-white font-black text-base md:text-xl px-8 py-5 md:px-14 md:py-8 rounded-2xl md:rounded-[3rem] hover:scale-105 md:hover:scale-110 md:hover:-rotate-2 active:scale-95 transition-all shadow-[0_20px_40px_-15px_rgba(168,85,247,0.5)] flex flex-col items-center justify-center gap-1 md:gap-2 relative z-[60] cursor-pointer"
            >
              <span className="flex items-center gap-2">Quero criar meu site <ArrowRight className="w-5 h-5 md:w-7 md:h-7 group-hover:translate-x-2 transition-transform" /></span>
              <span className="text-xs md:text-sm font-medium opacity-80 font-normal normal-case">Encontre um site pronto ou conte o que você precisa.</span>
            </button>
            <button 
              onClick={() => router.push('/register?role=developer')}
              className="w-full sm:w-auto group bg-surface/80 border-2 border-surface-border text-foreground font-black text-base md:text-xl px-8 py-5 md:px-14 md:py-8 rounded-2xl md:rounded-[3rem] hover:bg-white hover:text-black hover:scale-105 md:hover:scale-110 md:hover:rotate-2 transition-all flex flex-col items-center justify-center gap-1 md:gap-2 backdrop-blur-3xl shadow-2xl relative z-[60] cursor-pointer"
            >
              <span className="flex items-center gap-2"><Monitor className="w-5 h-5 md:w-6 md:h-6 text-accent group-hover:text-black transition-colors" /> Sou desenvolvedor</span>
              <span className="text-xs md:text-sm font-medium opacity-80 font-normal normal-case">Apresente seu trabalho e encontre projetos pela plataforma.</span>
            </button>
          </motion.div>
        </motion.div>

        {/* Selo de Rolar para Baixo */}
        <div 
          onClick={() => window.scrollTo({ top: window.innerHeight + 50, behavior: 'smooth' })}
          className="absolute bottom-10 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-center cursor-pointer group"
        >
          <div className="w-20 h-20 md:w-24 md:h-24 bg-black border border-surface-border text-white rounded-full flex items-center justify-center relative shadow-2xl transition-all duration-300 group-hover:scale-105 active:scale-95 group-hover:border-accent/40">
            <svg viewBox="0 0 100 100" className="w-full h-full animate-[spin_12s_linear_infinite]">
              <path id="circlePath" d="M 50, 50 m -35, 0 a 35,35 0 1,1 70,0 a 35,35 0 1,1 -70,0" fill="none" />
              <text fill="white" className="text-[8px] font-black uppercase tracking-[0.22em] fill-current">
                <textPath href="#circlePath" startOffset="0%">ROLE PARA BAIXO • ROLE PARA BAIXO • </textPath>
              </text>
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <ArrowDown className="w-4 h-4 md:w-5 md:h-5 text-white animate-bounce" />
            </div>
          </div>
        </div>

        <motion.div style={{ y: useTransform(scrollYProgress, [0, 1], [0, -400]) }} className="absolute top-[20%] -left-32 w-[600px] h-[600px] bg-accent/10 rounded-full blur-[140px] pointer-events-none" />
      </section>

      <section 
        className="relative z-10 border-t border-surface-border bg-background px-4 py-16 md:px-6 md:py-24 shadow-[0_-30px_60px_rgba(0,0,0,0.95)]"
      >
        <div className="mx-auto max-w-7xl">
          <div className="mb-10 flex flex-col gap-4 text-center md:mb-14 md:flex-row md:items-end md:justify-between md:text-left">
            <div><p className="mb-3 text-xs font-black uppercase tracking-[0.24em] text-accent">A experiência Susanoo</p><h2 className="text-3xl font-black uppercase italic tracking-tighter md:text-5xl">Um processo claro, do começo à publicação.</h2></div>
            <div className="flex justify-center gap-1 text-accent md:justify-end"><Star className="h-5 w-5 fill-current" /><Star className="h-5 w-5 fill-current" /><Star className="h-5 w-5 fill-current" /><Star className="h-5 w-5 fill-current" /><Star className="h-5 w-5 fill-current" /></div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["\"O processo foi muito mais claro do que eu esperava. Hoje meu site finalmente representa a qualidade do meu negócio.\"", "Marina A.", "Empreendedora"],
              ["\"A Susanoo transformou uma ideia solta em uma presença digital profissional, rápida e muito bonita.\"", "Rafael M.", "Fundador de marca"],
              ["\"Ter acompanhamento em cada etapa fez toda a diferença. Foi simples, seguro e o resultado superou as expectativas.\"", "Camila R.", "Gestora comercial"],
            ].map(([quote, name, role]) => <article key={name} className="rounded-[2rem] border border-surface-border bg-background p-7 shadow-sm md:p-8"><Quote className="mb-6 h-8 w-8 text-accent/50" /><p className="min-h-28 text-base font-bold leading-relaxed text-foreground/75">{quote}</p><div className="mt-7 border-t border-surface-border pt-5"><p className="font-black">{name}</p><p className="mt-1 text-xs font-bold uppercase tracking-wider text-foreground/40">{role}</p></div></article>)}
          </div>
          <div className="mt-8 grid grid-cols-1 divide-y divide-surface-border rounded-[1.75rem] border border-surface-border bg-background md:grid-cols-3 md:divide-x md:divide-y-0">
            {[["Atendimento", "Conversa direta durante o projeto"], ["Projeto", "Etapas acompanhadas pelo painel"], ["Publicação", "Da primeira conversa ao site no ar"]].map(([label, value]) => <div key={label} className="flex items-center justify-center gap-3 px-6 py-5 text-center"><BadgeCheck className="h-5 w-5 shrink-0 text-accent" /><span><span className="block text-xs font-black uppercase tracking-wider text-foreground/40">{label}</span><span className="text-sm font-black">{value}</span></span></div>)}
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="py-20 md:py-40 px-4 md:px-6 bg-background relative z-10 border-t border-surface-border">
        <div className="max-w-7xl mx-auto">
          <div className="mb-16 md:mb-24 px-2 md:px-4 text-center md:text-left">
            <h2 className="text-3xl md:text-5xl lg:text-7xl font-black tracking-tighter mb-6 md:mb-8 bg-gradient-to-br from-foreground to-foreground/40 bg-clip-text text-transparent italic leading-tight uppercase">
              Seu site, do planejamento à publicação
            </h2>
            <p className="text-base md:text-xl text-foreground/40 font-bold max-w-2xl leading-relaxed italic border-l-4 border-accent pl-4 md:pl-8">
              Você acompanha o que está sendo feito, conversa com a equipe e sabe qual é o próximo passo até a publicação do seu site.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-8 h-auto px-2 md:px-4">
             {/* Card 1: Comunicação */}
             <div className="md:col-span-2 md:row-span-2 bg-surface/30 backdrop-blur-3xl border border-surface-border rounded-3xl md:rounded-[3.5rem] p-6 md:p-16 flex flex-col justify-between overflow-hidden relative shadow-3xl">
                <div className="absolute top-0 right-0 w-full h-full bg-gradient-to-br from-accent/10 to-transparent opacity-0 transition-all duration-700" />
                <div className="relative z-10">
                  <div className="w-12 h-12 md:w-20 md:h-20 bg-accent/10 rounded-xl md:rounded-[2.5rem] flex items-center justify-center mb-6 md:mb-10 border border-accent/20">
                     <MessageSquare className="w-6 h-6 md:w-10 md:h-10 text-accent" />
                  </div>
                  <h3 className="text-2xl md:text-4xl lg:text-5xl font-black tracking-tighter mb-4 md:mb-6 leading-tight uppercase">Você sabe o que está acontecendo.</h3>
                  <p className="text-sm md:text-lg lg:text-xl text-foreground/55 font-bold leading-relaxed italic">
                    Acompanhe o andamento pelo painel e converse com a equipe responsável pelo seu site. Se surgir uma dúvida, você sabe onde perguntar.
                  </p>
                </div>
             </div>

             {/* Card 2: Performance */}
             <div className="md:col-span-1 bg-surface/30 backdrop-blur-3xl border border-surface-border rounded-3xl md:rounded-[3.5rem] p-6 md:p-12 flex flex-col items-start gap-6 md:gap-10 relative overflow-hidden transition-all hover:bg-surface/50 shadow-2xl">
                <div className="shrink-0 w-16 h-16 md:w-24 md:h-24 bg-accent/10 rounded-2xl md:rounded-[2.5rem] flex items-center justify-center border border-accent/20">
                   <Zap className="w-8 h-8 md:w-12 md:h-12 text-accent" />
                </div>
                <div>
                   <h3 className="text-xl md:text-2xl font-black mb-2 md:mb-3 italic uppercase">Um site pensado para carregar bem</h3>
                   <p className="text-sm md:text-base text-foreground/40 font-bold">Trabalhamos para que seu site abra com agilidade e funcione bem em diferentes telas.</p>
                </div>
             </div>

             {/* Card 3: Publicação */}
             <div className="md:col-span-1 bg-surface/30 backdrop-blur-3xl border border-surface-border rounded-3xl md:rounded-[3.5rem] p-6 md:p-12 overflow-hidden flex flex-col justify-between hover:border-accent/40 transition-colors shadow-xl">
                <div className="shrink-0 w-12 h-12 md:w-16 md:h-16 bg-accent/10 rounded-xl md:rounded-2xl flex items-center justify-center border border-accent/20 mb-6 md:mb-10">
                   <Rocket className="w-6 h-6 md:w-8 md:h-8 text-accent" />
                </div>
                <div>
                   <h3 className="text-lg md:text-2xl font-black mb-2 uppercase italic tracking-tighter">Publicação com orientação</h3>
                   <p className="text-[10px] md:text-xs font-black text-foreground/30 uppercase">Quando o site estiver pronto, ajudamos a colocá-lo no ar e explicamos os próximos passos.</p>
                </div>
             </div>

             {/* Card 4: Segurança */}
             <div className="md:col-span-1 bg-surface/30 backdrop-blur-3xl border border-surface-border rounded-3xl md:rounded-[3.5rem] p-6 md:p-12 overflow-hidden flex flex-col justify-between hover:border-accent/40 transition-colors shadow-xl">
                <div className="shrink-0 w-12 h-12 md:w-16 md:h-16 bg-accent/10 rounded-xl md:rounded-2xl flex items-center justify-center border border-accent/20 mb-6 md:mb-10">
                   <Shield className="w-6 h-6 md:w-8 md:h-8 text-accent" />
                </div>
                <div>
                   <h3 className="text-lg md:text-2xl font-black mb-2 uppercase italic tracking-tighter">Revisão antes de publicar</h3>
                   <p className="text-[10px] md:text-xs font-black text-foreground/30 uppercase">Revisamos os detalhes do projeto com você para alinhar o que está pronto antes de colocar o site no ar.</p>
                </div>
             </div>

             {/* Card 5: Suporte */}
             <div className="md:col-span-2 bg-foreground text-background rounded-3xl md:rounded-[3.5rem] p-6 md:p-12 flex flex-col justify-between overflow-hidden relative shadow-[0_30px_60px_-10px_rgba(0,0,0,0.5)]">
                <div className="absolute inset-0 bg-accent/20 rotate-12 translate-x-1/2 translate-y-1/2 rounded-full blur-[80px]" />
                <div className="text-4xl md:text-6xl font-black text-accent mb-4 md:mb-auto relative z-10 origin-left">7 dias</div>
                <div className="relative z-10 font-bold text-lg md:text-2xl uppercase tracking-tighter leading-none italic mb-4">
                   Suporte após a entrega.
                </div>
                <p className="text-sm md:text-base text-background/80 relative z-10 font-bold">Nesse período, você pode pedir ajuda com dúvidas e ajustes iniciais, sem custo adicional.</p>
             </div>
          </div>
        </div>
      </section>

      {/* Social Proof */}
      <section className="relative z-10 overflow-hidden bg-[#070707] px-4 py-20 text-white md:px-6 md:py-28">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent/20 blur-[110px]" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 text-center lg:grid-cols-[0.8fr_1.2fr] lg:text-left">
          <div>
            <p className="mb-3 text-[10px] font-black uppercase tracking-[0.3em] text-violet-400">Resultados que ganham forma</p>
            <div className="flex items-baseline justify-center gap-3 lg:justify-start">
              <StatsCounter value={1200} suffix="+" className="text-6xl font-black italic tracking-[-0.07em] sm:text-7xl md:text-8xl" />
            </div>
            <p className="mt-2 text-sm font-bold uppercase tracking-[0.18em] text-white/45">clientes atendidos</p>
          </div>

          <div className="rounded-[2rem] bg-white/[0.035] px-5 py-10 ring-1 ring-inset ring-white/10 sm:px-10 md:py-14">
            <p className="mb-5 text-[10px] font-black uppercase tracking-[0.28em] text-white/35">A experiência Susanoo</p>
            <FlipText phrases={EXPERIENCE_PHRASES} className="text-3xl font-black uppercase italic leading-[0.95] tracking-[-0.045em] sm:text-4xl md:text-5xl" />
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-20 md:py-32 px-4 md:px-6 bg-background relative z-10 border-t border-surface-border">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-black tracking-tighter mb-4 uppercase italic">
              Dúvidas Frequentes
            </h2>
            <p className="text-base md:text-lg text-foreground/40 font-bold max-w-xl mx-auto italic">
              Tem dúvidas sobre o andamento do projeto, pagamentos ou suporte? Veja as respostas mais comuns.
            </p>
          </div>

          <div className="flex flex-col gap-3.5 mb-10">
            {[
              {
                q: "Como acompanho meu projeto?",
                a: "Depois que o pagamento for confirmado, você acompanha as etapas pelo seu painel. Ali, pode consultar o cronograma, as tarefas e o que já foi concluído."
              },
              {
                q: "Como posso pagar?",
                a: "Você pode pagar por Pix ou cartão de crédito. A confirmação do Pix libera o projeto automaticamente. As opções disponíveis aparecem no checkout."
              },
              {
                q: "Como falo com quem está desenvolvendo meu site?",
                a: "Abra o Chat no painel do cliente para conversar com o profissional responsável e tirar dúvidas durante o projeto."
              },
              {
                q: "Meu site vai aparecer no Google?",
                a: "Podemos estruturar o site com boas práticas de SEO, como títulos claros e informações organizadas. Isso ajuda o Google a entender suas páginas, mas não garante uma posição específica nos resultados."
              }
            ].map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  className={`bg-surface/40 backdrop-blur-md border border-surface-border rounded-2xl overflow-hidden transition-all duration-300 ${
                    isOpen ? "shadow-md hover:border-accent/40" : "hover:border-foreground/10"
                  }`}
                >
                  <button
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full text-left p-5 flex items-center justify-between gap-4 font-black text-sm md:text-base text-foreground cursor-pointer"
                  >
                    <span className={isOpen ? "text-accent" : ""}>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-accent shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-foreground/40 shrink-0" />
                    )}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2, ease: "easeInOut" }}
                      >
                        <div className="px-5 pb-5 text-xs md:text-sm text-foreground/60 leading-relaxed border-t border-surface-border/50 pt-3.5 font-medium">
                          {item.a}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          <div className="text-center">
            <button
              onClick={() => router.push("/faq")}
              className="group inline-flex items-center gap-2 text-xs font-black uppercase tracking-widest text-accent hover:opacity-80 transition-opacity cursor-pointer"
            >
              Ver todas as dúvidas no FAQ completo <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>
      </section>

      {/* Partners / Trust Strip */}
      <section className="relative z-10 py-12 md:py-24 px-6 border-y border-surface-border bg-foreground overflow-hidden">
         <div className="max-w-7xl mx-auto text-center grayscale opacity-40 hover:grayscale-0 hover:opacity-100 transition-all duration-700">
            <div className="text-2xl sm:text-3xl md:text-5xl font-black tracking-tighter cursor-default italic uppercase break-words leading-tight text-background">
              SITES • E-COMMERCE • MARKETPLACE • DESIGN • DESENVOLVIMENTO • IA • SUSANOO
            </div>
         </div>
      </section>

      {/* Footer */}
      <footer className="relative z-10 py-24 px-6 border-t border-surface-border bg-background">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col md:flex-row justify-between items-start gap-12 mb-20">
             <div className="flex flex-col gap-6">
                <Logo size="lg" />
                <p className="text-foreground/40 font-bold max-w-sm italic">Exclusividade técnica e visual para marcas que não aceitam o comum.</p>
             </div>
          </div>
          <div className="pt-12 border-t border-surface-border flex flex-col sm:row justify-between items-center gap-6 text-center">
            <div className="text-foreground/20 text-[10px] font-black uppercase tracking-[0.6em]">
              © {new Date().getFullYear()} Susanoo Operações Digitais.
            </div>
            <nav aria-label="Documentos legais" className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-bold text-foreground/50">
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
