"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BackButton } from "@/components/BackButton";
import { ProjectStory } from "@/components/home/ProjectStory";
import { PublicFooter } from "@/components/home/PublicFooter";
import { SEGMENTS, type Segment } from "@/components/home/SitePreview";

export default function TutorialPage() {
  const [segment, setSegment] = useState<Segment>("barbearia");
  return (
    <main className="relative min-h-screen bg-background text-foreground selection:bg-accent selection:text-white">
      <section className="mx-auto max-w-7xl px-5 pb-16 pt-24 md:px-8 md:pt-28">
        <BackButton />
        <h1 className="mt-10 max-w-5xl font-display text-5xl font-bold leading-[0.96] tracking-[-0.04em] text-balance md:text-8xl">Da primeira conversa ao site no ar.</h1>
        <div className="mt-10 flex flex-col justify-between gap-8 md:flex-row md:items-end">
          <p className="max-w-md text-lg leading-relaxed text-foreground/70">Você participa das decisões e acompanha tudo. Escolha um tipo de negócio e role a página para ver um exemplo.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de negócio do exemplo">
            {(Object.keys(SEGMENTS) as Segment[]).map((key) => (
              <button key={key} type="button" aria-pressed={segment === key} onClick={() => setSegment(key)} className="h-11 cursor-pointer rounded-full border border-surface-border px-4 text-sm font-medium transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-pressed:bg-foreground aria-pressed:text-background">
                {SEGMENTS[key].label}
              </button>
            ))}
          </div>
        </div>
      </section>
      <ProjectStory name="" segment={segment} palette="azul" />
      <section className="mx-auto max-w-7xl px-5 py-28 md:px-8 md:py-40">
        <h2 className="max-w-4xl font-display text-4xl font-bold leading-[1] tracking-[-0.035em] text-balance md:text-7xl">Depois de publicar, são mais 7 dias de suporte.</h2>
        <Link href="/register?role=client" className="group mt-10 inline-flex h-14 items-center gap-2 rounded-full bg-foreground px-8 text-lg font-semibold text-background transition-transform duration-150 active:scale-[0.97]">
          Quero meu site <ArrowRight className="h-5 w-5 transition-transform duration-150 group-hover:translate-x-1" aria-hidden="true" />
        </Link>
      </section>
      <PublicFooter />
    </main>
  );
}
