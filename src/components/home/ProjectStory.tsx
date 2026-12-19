"use client";

import { useRef, useState } from "react";
import { motion, useMotionValueEvent, useScroll, useTransform, type MotionValue } from "framer-motion";
import { ArrowDown, Check } from "lucide-react";
import { useMotionPreferences } from "@/components/motion-preferences";
import { BrowserFrame, SEGMENTS, SitePreview, siteAddress, type SiteProps } from "./SitePreview";

const EASE = [0.23, 1, 0.32, 1] as const;
const STEPS = [
  ["Você conta o que precisa", "Objetivo, público e referências. Do seu jeito, sem termo técnico."],
  ["Você aprova o plano", "O que será feito, o investimento e o prazo. Nada começa antes do seu sim."],
  ["Você vê o site nascer", "Acompanhe as etapas, converse no chat e comente pelo painel."],
  ["Seu site vai ao ar", "Você revisa a versão final. Depois da sua aprovação, ele é publicado."],
] as const;

function Chat({ name, segment }: SiteProps) {
  const lines = [
    [true, `Oi! Quero um site para ${name.trim() || SEGMENTS[segment].fallback.replace(/^Seu/, "o meu").replace(/^Sua/, "a minha")}.`],
    [false, "Legal! O que ele precisa resolver primeiro?"],
    [true, "Mostrar o que eu faço e facilitar o contato."],
    [false, "Combinado. Vou montar o plano para você aprovar."],
  ] as const;
  return (
    <ul className="mx-auto flex w-full max-w-lg flex-col gap-3">
      {lines.map(([mine, text], index) => (
        <motion.li
          key={index}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: index * 0.12, duration: 0.45, ease: EASE }}
          className={`max-w-[82%] rounded-3xl px-5 py-3 text-[15px] leading-snug md:text-lg ${mine ? "self-end rounded-br-md bg-[#6531e0] text-white" : "self-start rounded-bl-md bg-foreground/10 text-foreground"}`}
        >
          {text}
        </motion.li>
      ))}
    </ul>
  );
}

function Plan({ name, segment }: SiteProps) {
  const [approved, setApproved] = useState(false);
  const rows = [
    ["O que entra", SEGMENTS[segment].items.join(", ")],
    ["Investimento", "Definido antes de começar"],
    ["Prazo", "A partir de 7 dias"],
  ];
  return (
    <div className="mx-auto w-full max-w-md -rotate-1 rounded-2xl bg-white p-6 text-[#18181d] shadow-[0_30px_60px_-25px_rgba(0,0,0,0.6)] md:p-8">
      <p className="truncate font-display text-2xl font-bold tracking-tight md:text-3xl">Plano: {name.trim() || SEGMENTS[segment].fallback}</p>
      <dl className="mt-5 divide-y divide-black/10 border-y border-black/10">
        {rows.map(([term, value]) => (
          <div key={term} className="flex justify-between gap-6 py-3 text-sm md:text-base">
            <dt className="text-[#5b5b66]">{term}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        onClick={() => setApproved((value) => !value)}
        aria-pressed={approved}
        className={`mt-6 flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-base font-semibold text-white transition-[background-color,transform] duration-200 active:scale-[0.97] ${approved ? "bg-[#12694a]" : "bg-[#18181d]"}`}
      >
        {approved ? <><Check className="h-5 w-5" aria-hidden="true" /> Aprovado por você</> : "Aprovar plano"}
      </button>
    </div>
  );
}

function StepBar({ progress, index }: { progress: MotionValue<number>; index: number }) {
  const scaleX = useTransform(progress, [index / STEPS.length, (index + 1) / STEPS.length], [0, 1]);
  return (
    <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/20">
      <motion.span style={{ scaleX }} className="block h-full origin-left rounded-full bg-foreground" />
    </span>
  );
}

/** As quatro etapas, conduzidas pela rolagem, com o site que o visitante montou. */
export function ProjectStory(props: SiteProps) {
  const { reduceMotion } = useMotionPreferences();
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const pending = useTransform(scrollYProgress, [0.53, 0.72], [100, 0]);
  const clipPath = useTransform(pending, (value) => `inset(0 ${value}% 0 0)`);
  const edge = useTransform(pending, (value) => `${100 - value}%`);
  useMotionValueEvent(scrollYProgress, "change", (value) => setStep(Math.min(3, Math.max(0, Math.floor(value * 4)))));

  const goTo = (index: number) => {
    const el = ref.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top + (el.offsetHeight - window.innerHeight) * ((index + 0.5) / 4), behavior: "smooth" });
  };

  const stage = (index: number, scrub: boolean) => {
    if (index === 0) return <Chat {...props} />;
    if (index === 1) return <Plan {...props} />;
    return (
      <div className="relative w-full">
        <BrowserFrame address={index === 3 ? siteAddress(props.name) : "prévia do projeto"}>
          {index === 2 && scrub ? (
            <>
              <div className="absolute inset-0"><SitePreview {...props} wireframe /></div>
              <motion.div className="absolute inset-0" style={{ clipPath }}><SitePreview {...props} /></motion.div>
              <motion.div className="absolute inset-y-0 w-0.5 bg-[#18181d]" style={{ left: edge }} aria-hidden="true" />
            </>
          ) : <SitePreview {...props} />}
        </BrowserFrame>
        {index === 3 && (
          <div className="absolute inset-x-0 -bottom-5 flex justify-center">
            <motion.p
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: "spring", duration: 0.5, bounce: 0.25, delay: 0.1 }}
              className="flex items-center gap-2 rounded-full bg-[#12694a] px-5 py-2.5 text-sm font-semibold text-white"
            >
              <Check className="h-4 w-4" aria-hidden="true" /> Está no ar
            </motion.p>
          </div>
        )}
      </div>
    );
  };

  return (
    <section aria-label="Como funciona">
      {reduceMotion ? (
        <div ref={ref} className="relative mx-auto grid max-w-6xl gap-20 px-5 py-20">
          {STEPS.map(([title, text], index) => (
            <div key={title} className="grid items-center gap-8 md:grid-cols-2">
              <div>
                <h3 className="font-display text-3xl font-bold tracking-tight md:text-4xl">{title}</h3>
                <p className="mt-3 text-lg text-foreground/70">{text}</p>
              </div>
              {stage(index, false)}
            </div>
          ))}
        </div>
      ) : (
        <div ref={ref} className="relative h-[460vh]">
          <div className="sticky top-0 flex h-svh items-center overflow-clip">
            <div className="mx-auto grid w-full max-w-7xl items-center gap-8 px-5 md:grid-cols-[0.8fr_1.2fr] md:gap-16 md:px-8">
              <ol className="order-2 grid md:order-1 md:gap-7">
                {STEPS.map(([title, text], index) => (
                  <li key={title} className={`col-start-1 row-start-1 transition-opacity duration-300 md:col-auto md:row-auto ${step === index ? "opacity-100" : "pointer-events-none opacity-0 max-md:duration-0 md:pointer-events-auto md:opacity-40 md:hover:opacity-70"}`}>
                    <button type="button" onClick={() => goTo(index)} aria-current={step === index ? "step" : undefined} className="cursor-pointer text-left font-display text-3xl font-bold leading-[1.05] tracking-[-0.03em] md:text-[2.6rem]">
                      {title}
                    </button>
                    <div className={`grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${step === index ? "grid-rows-[1fr]" : "md:grid-rows-[0fr]"}`}>
                      <p className="overflow-hidden text-base leading-relaxed text-foreground/70 md:text-lg"><span className="block pt-3">{text}</span></p>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="order-1 flex h-[46svh] items-center md:order-2 md:h-[70svh]">
                <motion.div key={step} className="w-full" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE }}>
                  {stage(step, true)}
                </motion.div>
              </div>
            </div>
            <div className="pointer-events-none absolute inset-x-0 bottom-5 mx-auto w-full max-w-xs px-5 md:bottom-8" aria-hidden="true">
              <div className="flex gap-1.5">
                {STEPS.map(([title], index) => <StepBar key={title} progress={scrollYProgress} index={index} />)}
              </div>
              <p className="mt-3 flex items-center justify-between text-sm font-medium text-foreground/75">
                <span className="tabular-nums">Etapa {step + 1} de {STEPS.length}</span>
                <span className="flex items-center gap-1.5">Continue rolando <ArrowDown className="h-4 w-4 animate-bounce" /></span>
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
