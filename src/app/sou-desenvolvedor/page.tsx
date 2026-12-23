"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { BackButton } from "@/components/BackButton";
import { LitText } from "@/components/home/LitText";
import { PublicFooter } from "@/components/home/PublicFooter";

const SKILLS = ["Front-end", "Back-end", "UI/UX", "E-commerce", "SEO", "Landing pages"] as const;

const STEPS = [
  ["Crie seu perfil", "Conte quais serviços você oferece e quais são suas principais habilidades."],
  ["Mostre seu trabalho", "Adicione suas especialidades e exemplos do seu portfólio."],
  ["Passe pela análise", "A equipe revisa os perfis antes de liberar a participação na rede."],
  ["Converse sobre projetos", "Conheça oportunidades e fale com clientes sobre o que você pode entregar."],
] as const;

function Cta({ children }: { children: string }) {
  return (
    <Link href="/register?role=developer" className="group inline-flex h-14 w-fit items-center gap-2 rounded-full bg-foreground px-8 text-lg font-semibold text-background transition-transform duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
      {children} <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}

/** Cartão de perfil de exemplo que o visitante preenche. */
function ProfileDemo() {
  const [name, setName] = useState("");
  const [skills, setSkills] = useState<string[]>(["Front-end"]);
  const toggle = (skill: string) => setSkills((current) => current.includes(skill) ? current.filter((item) => item !== skill) : [...current, skill]);
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
  return (
    <div className="grid gap-10 md:grid-cols-2 md:items-center md:gap-16">
      <div>
        <h2 className="font-display text-4xl font-bold leading-[1] tracking-[-0.035em] text-balance md:text-6xl">Veja como seu perfil começa.</h2>
        <label htmlFor="dev-name" className="mb-2 mt-10 block text-sm font-medium text-foreground/70">Seu nome</label>
        <input id="dev-name" value={name} maxLength={32} autoComplete="name" onChange={(event) => setName(event.target.value)} placeholder="Digite seu nome" className="h-12 w-full max-w-sm border-b-2 border-foreground/25 bg-transparent text-xl outline-none transition-colors duration-150 placeholder:text-foreground/55 focus:border-foreground" />
        <div className="mt-8 flex max-w-md flex-wrap gap-2" role="group" aria-label="Especialidades">
          {SKILLS.map((skill) => (
            <button key={skill} type="button" aria-pressed={skills.includes(skill)} onClick={() => toggle(skill)} className="h-11 cursor-pointer rounded-full border border-surface-border px-4 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:bg-foreground aria-pressed:text-background">{skill}</button>
          ))}
        </div>
      </div>
      <div className="rotate-2 rounded-3xl bg-[#7c3aed] p-8 text-white md:p-10">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white font-display text-3xl font-bold text-[#7c3aed]">{initials}</span>
        <p className="mt-16 font-display text-4xl font-bold leading-none tracking-[-0.03em] [overflow-wrap:anywhere] md:text-5xl">{name.trim() || "Seu nome"}</p>
        <div className="mt-5 flex min-h-16 flex-wrap content-start gap-x-4 gap-y-1 text-lg">
          {skills.length ? skills.map((skill) => (
            <motion.span key={skill} layout="position" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}>{skill}</motion.span>
          )) : <span className="text-white/80">Escolha uma especialidade</span>}
        </div>
      </div>
    </div>
  );
}

export default function SouDesenvolvedorPage() {
  return (
    <main className="relative min-h-screen overflow-x-clip bg-background text-foreground selection:bg-accent selection:text-white">
      <section className="mx-auto max-w-7xl px-5 pb-24 pt-24 md:px-8 md:pb-32 md:pt-28">
        <BackButton />
        <h1 className="mt-10 max-w-5xl font-display text-5xl font-bold leading-[0.96] tracking-[-0.04em] text-balance md:text-8xl">Você faz sites. Os clientes estão aqui.</h1>
        <div className="mt-10 flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <p className="max-w-md text-lg leading-relaxed text-foreground/70">Crie seu perfil, apresente seu portfólio e converse com pequenos negócios que procuram quem faça o site deles.</p>
          <Cta>Criar meu perfil</Cta>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28"><ProfileDemo /></section>
      <section className="px-5 py-28 md:px-8 md:py-40">
        <LitText className="mx-auto max-w-5xl font-display text-3xl font-bold leading-[1.15] tracking-[-0.03em] md:text-6xl md:leading-[1.08]" text="Seu portfólio e suas avaliações em um só lugar. Etapas e acordos registrados pela plataforma. Saldo e repasses por Pix para acompanhar na sua conta." />
      </section>
      <section className="mx-auto max-w-7xl px-5 py-20 md:px-8 md:py-28">
        <h2 className="max-w-3xl font-display text-4xl font-bold leading-[1] tracking-[-0.035em] text-balance md:text-6xl">Do perfil ao primeiro projeto</h2>
        <ol className="mt-14 border-t border-surface-border">
          {STEPS.map(([title, text], index) => (
            <motion.li key={title} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.5 }} transition={{ duration: 0.5, ease: [0.23, 1, 0.32, 1] }} className="grid gap-3 border-b border-surface-border py-8 md:grid-cols-[5rem_1fr_1fr] md:items-baseline">
              <span className="font-display text-2xl font-bold text-foreground/60">{index + 1}</span>
              <h3 className="font-display text-2xl font-bold tracking-tight md:text-4xl">{title}</h3>
              <p className="max-w-md leading-relaxed text-foreground/70">{text}</p>
            </motion.li>
          ))}
        </ol>
        <div className="mt-14 flex flex-col gap-6 sm:flex-row sm:items-center">
          <Cta>Criar meu perfil</Cta>
          <Link href="/acordo-desenvolvedor" className="font-semibold underline underline-offset-4">Ler o acordo do desenvolvedor</Link>
        </div>
      </section>
      <PublicFooter />
    </main>
  );
}
