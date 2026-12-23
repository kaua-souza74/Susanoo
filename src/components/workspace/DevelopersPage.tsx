"use client";
import { SelectMenu } from "@/components/ui/select-menu";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ArrowRight, MessageSquareText, Search, Users, X } from "lucide-react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { loadPublicDevelopers } from "@/lib/profile-social.mjs";
import DeveloperCard, { type DeveloperProfile } from "@/components/developers/DeveloperCard";
import { Skeleton } from "@/components/ui/skeleton";

export default function DevelopersPage() {
  const [search, setSearch] = useState("");
  const [developers, setDevelopers] = useState<DeveloperProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [skill, setSkill] = useState<string | null>(null);
  const [sort, setSort] = useState<"relevance" | "rating">("relevance");
  const [kind, setKind] = useState<"all" | "team" | "verified">("all");
  const router = useRouter();

  useEffect(() => {
    let active = true;

    const fetchDevelopers = async () => {
      setLoading(true);
      setLoadError(false);
      try {
        const data = await loadPublicDevelopers(supabase);
        if (active) setDevelopers(data);
      } catch (error) {
        console.error("Erro ao buscar diretório público de desenvolvedores:", error);
        if (active) {
          setDevelopers([]);
          setLoadError(true);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void fetchDevelopers();
    return () => {
      active = false;
    };
  }, [retryCount]);

  const filteredDevelopers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("pt-BR");
    const completeness = (d: DeveloperProfile) => (d.avatar_url || d.avatar ? 2 : 0) + (d.bio ? 2 : 0) + ((d.skills || []).length ? 1 : 0) + (d.location ? 1 : 0) + (d.verified ? 4 : 0) + (d.team_member ? 3 : 0);
    const ratingOf = (d: DeveloperProfile) => (Number(d.reviews) > 0 ? Number(d.rating) || 0 : 0);
    return developers
      .filter((developer) => {
        if (skill && !(developer.skills || []).includes(skill)) return false;
        if (kind === "team" && !developer.team_member) return false;
        if (kind === "verified" && !developer.verified) return false;
        if (!query) return true;
        const searchableValues = [developer.name, developer.role, developer.location, developer.bio, ...(developer.skills || [])];
        return searchableValues.some((value) => value?.toLocaleLowerCase("pt-BR").includes(query));
      })
      .sort((a, b) => sort === "rating" ? ratingOf(b) - ratingOf(a) || completeness(b) - completeness(a) : completeness(b) - completeness(a));
  }, [developers, search, skill, sort, kind]);

  const topSkills = useMemo(() => {
    const counts = new Map<string, number>();
    developers.forEach(d => (d.skills || []).filter(Boolean).forEach(s => counts.set(s, (counts.get(s) || 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([s]) => s);
  }, [developers]);
  const stats = useMemo(() => ({
    verified: developers.filter(d => d.verified).length,
    reviewed: developers.filter(d => Number(d.reviews) > 0).length,
    cities: new Set(developers.map(d => d.location).filter(Boolean)).size,
  }), [developers]);

  return (
    <MotionConfig>
    <main className="custom-scrollbar min-h-full w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
      <div className="mx-auto w-full max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-baseline gap-2.5 text-2xl font-semibold tracking-[-0.02em]">
              Profissionais
              {!loading && developers.length > 0 && <span className="text-base font-normal tabular-nums text-foreground/50">{developers.length}</span>}
            </h1>
            <p className="mt-1 text-sm text-foreground/65">Desenvolvedores da rede Susanoo. Veja o perfil ou converse direto.</p>
          </div>
          <label className="relative block w-full sm:w-72">
            <span className="sr-only">Buscar profissionais</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/50" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nome, especialidade ou cidade"
              className="h-9 w-full rounded-lg bg-foreground/[0.05] pl-9 pr-9 text-sm outline-none transition-colors placeholder:text-foreground/50 focus:bg-foreground/[0.08]"
            />
            {search ? (
              <button type="button" onClick={() => setSearch("")} aria-label="Limpar busca" className="absolute right-1 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-foreground/60 transition-colors hover:text-foreground">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </label>
        </header>

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="min-w-0">
        {!loading && !loadError && developers.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por especialidade">
              {[null, ...topSkills].map(item => {
                const active = skill === item;
                return (
                  <button key={item ?? "all"} type="button" aria-pressed={active} onClick={() => setSkill(item)} className={`h-8 rounded-full px-3 text-[13px] transition-colors ${active ? "bg-foreground text-background" : "text-foreground/70 ring-1 ring-surface-border hover:text-foreground"}`}>
                    {item ?? "Todos"}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-2">
            <SelectMenu ariaLabel="Tipo de perfil" className="min-w-40" triggerClassName="h-8 rounded-lg px-2.5 text-[13px]" value={kind} onChange={v => setKind(v as typeof kind)} options={[{ value: "all", label: "Todos os perfis" }, { value: "team", label: "Equipe Susanoo" }, { value: "verified", label: "Verificados" }]} />
            <label className="flex items-center gap-2 text-[13px] text-foreground/60">
              Ordenar
              <SelectMenu ariaLabel="Ordenar" className="min-w-48" triggerClassName="h-8 rounded-lg px-2.5 text-[13px]" value={sort} onChange={v => setSort(v as typeof sort)} options={[{ value: "relevance", label: "Perfis mais completos" }, { value: "rating", label: "Melhor avaliados" }]} />
            </label>
            </div>
          </div>
        )}
        <section aria-label="Lista de profissionais" aria-live="polite">
          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
              {Array.from({ length: 6 }, (_, index) => (
                <div key={index} className="rounded-xl border border-surface-border p-5">
                  <div className="flex items-center gap-3.5">
                    <Skeleton className="h-12 w-12 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-1/2 rounded" />
                      <Skeleton className="h-3 w-1/3 rounded" />
                    </div>
                  </div>
                  <Skeleton className="mt-5 h-3 w-4/5 rounded" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div role="alert" className="flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
              <h2 className="text-sm font-semibold">Não foi possível carregar os profissionais</h2>
              <p className="mt-1 text-[13px] text-foreground/60">Verifique sua conexão e tente de novo.</p>
              <button type="button" onClick={() => setRetryCount((count) => count + 1)} className="mt-5 h-9 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
                Tentar novamente
              </button>
            </div>
          ) : filteredDevelopers.length > 0 ? (
            <motion.ul layout className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <AnimatePresence mode="popLayout" initial={false}>
                {filteredDevelopers.map((developer, index) => (
                  <motion.li
                    key={developer.id}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0, transition: { duration: 0.25, delay: Math.min(index, 8) * 0.03, ease: [0.22, 1, 0.36, 1] } }}
                    exit={{ opacity: 0, scale: 0.98 }}
                  >
                    <DeveloperCard developer={developer} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </motion.ul>
          ) : search ? (
            <p className="py-16 text-center text-sm text-foreground/55">
              Ninguém encontrado para &ldquo;{search}&rdquo;. <button type="button" onClick={() => setSearch("")} className="underline underline-offset-2 hover:text-foreground">Limpar busca</button>
            </p>
          ) : (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><Users className="h-5 w-5" /></span>
              <h2 className="mt-4 text-sm font-semibold">Nenhum profissional ainda</h2>
              <p className="mt-1 max-w-sm text-[13px] text-foreground/60">Os perfis públicos de desenvolvedores aparecem aqui.</p>
              <button type="button" onClick={() => router.push("/sou-desenvolvedor")} className="mt-5 h-9 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
                Quero ser profissional
              </button>
            </div>
          )}
        </section>
        </div>

        <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          {!loading && developers.length > 0 && (
            <dl className="grid grid-cols-3 divide-x divide-surface-border rounded-xl border border-surface-border text-center">
              {[{ l: "Perfis", v: developers.length }, { l: "Verificados", v: stats.verified }, { l: "Avaliados", v: stats.reviewed }].map(x => (
                <div key={x.l} className="px-2 py-3"><dd className="text-lg font-semibold tabular-nums">{x.v}</dd><dt className="text-[11px] text-foreground/60">{x.l}</dt></div>
              ))}
            </dl>
          )}
          <div className="rounded-xl border border-surface-border p-4">
            <h2 className="text-sm font-medium">Como contratar</h2>
            <ol className="mt-3 space-y-3">
              {[
                ["Escolha um perfil", "Veja especialidades, avaliações e trabalhos."],
                ["Converse", "Explique sua ideia pelo chat e combine escopo e prazo."],
                ["Acompanhe", "O andamento fica em Progresso integrado."],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-[11px] tabular-nums text-foreground/60">{i + 1}</span>
                  <div><p className="text-[13px]">{t}</p><p className="text-xs text-foreground/60">{d}</p></div>
                </li>
              ))}
            </ol>
          </div>
          <div className="rounded-xl border border-surface-border p-4">
            <h2 className="text-sm font-medium">Não sabe quem escolher?</h2>
            <p className="mt-1 text-[13px] text-foreground/65">Conte o que precisa e a equipe Susanoo indica o profissional certo.</p>
            <Link href="/chat" className="mt-3 flex h-9 items-center justify-center gap-1.5 rounded-lg bg-accent text-[13px] font-medium text-white transition-opacity hover:opacity-90">
              <MessageSquareText className="h-3.5 w-3.5" /> Falar com a Susanoo
            </Link>
          </div>
          <Link href="/sou-desenvolvedor" className="flex items-center justify-between rounded-xl px-4 py-3 text-[13px] text-foreground/70 ring-1 ring-surface-border transition-colors hover:text-foreground">
            É desenvolvedor? Entre para a rede <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </aside>
        </div>
      </div>
    </main>
    </MotionConfig>
  );
}
