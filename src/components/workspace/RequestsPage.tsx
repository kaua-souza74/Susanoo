"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, MessageSquareText, Plus, UserRound, Users, Wallet } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import { SupportCard } from "@/components/workspace/ProjectAside";

type SiteRequest = {
  id: string;
  project_name: string;
  business_type: string;
  description: string;
  requirements: string | null;
  budget_range: string | null;
  desired_deadline: string | null;
  assignment_type: "team" | "developer";
  status: string;
  chat_id: string | null;
  created_at: string;
};

/** Order of the request lifecycle; "cancelled" sits outside it. */
const FLOW = ["submitted", "triage", "quoted", "accepted", "in_progress", "delivered"] as const;

const STATUS: Record<string, { label: string; dot: string; next?: string }> = {
  submitted: { label: "Enviado", dot: "bg-foreground/40", next: "A equipe vai ler seu briefing e responder pelo chat." },
  triage: { label: "Em análise", dot: "bg-amber-400", next: "Estamos avaliando escopo e prazo. Pode surgir alguma pergunta no chat." },
  quoted: { label: "Proposta enviada", dot: "bg-accent", next: "Sua proposta está pronta. Revise valor e prazo no chat." },
  accepted: { label: "Aceito", dot: "bg-emerald-500", next: "Proposta aceita. O desenvolvimento começa em breve." },
  in_progress: { label: "Em desenvolvimento", dot: "bg-accent", next: "Acompanhe as etapas em Progresso integrado." },
  delivered: { label: "Entregue", dot: "bg-emerald-500" },
  cancelled: { label: "Cancelado", dot: "bg-red-500" },
};

const HOW_IT_WORKS = [
  ["Conte sua ideia", "Tipo de negócio, o que o site precisa ter e referências."],
  ["Receba uma proposta", "A equipe responde pelo chat com escopo, prazo e valor."],
  ["Aprove e acompanhe", "Depois de aceito, cada etapa aparece no seu painel."],
] as const;

type Filter = "all" | "open" | "closed";

export default function CustomSiteRequestsPage({ embedded = false }: { embedded?: boolean } = {}) {
  const [requests, setRequests] = useState<SiteRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDeveloper, setIsDeveloper] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error("Entre na sua conta para consultar as solicitações.");
        const { data: profile, error: profileError } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
        if (profileError || !profile) throw new Error("Não foi possível verificar o perfil desta conta.");
        const developer = profile?.role === "developer";
        let query = supabase.from("custom_site_requests").select("*").order("created_at", { ascending: false });
        query = developer ? query.eq("preferred_developer_id", user.id) : query.eq("client_id", user.id);
        const { data, error: loadError } = await query;
        if (loadError) throw new Error("Não foi possível carregar as solicitações.");
        if (active) {
          setIsDeveloper(developer);
          setRequests((data as SiteRequest[] | null) ?? []);
        }
      } catch (failure) { if (active) setError(failure instanceof Error ? failure.message : "Não foi possível carregar as solicitações."); }
      finally { if (active) setLoading(false); }
    };
    void load();
    return () => { active = false; };
  }, [revision]);

  if (loading) return <PageSkeleton variant="requests" />;

  const isClosed = (r: SiteRequest) => r.status === "delivered" || r.status === "cancelled";
  const counts = { all: requests.length, open: requests.filter(r => !isClosed(r)).length, closed: requests.filter(isClosed).length };
  const visible = requests.filter(r => filter === "all" ? true : filter === "open" ? !isClosed(r) : isClosed(r));
  const newHref = "/marketplace?customRequest=1";

  const HowItWorks = (
    <ol className="space-y-4">
      {HOW_IT_WORKS.map(([title, desc], i) => (
        <motion.li key={title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.06 }} className="flex gap-3">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-xs tabular-nums text-foreground/60">{i + 1}</span>
          <div>
            <p className="text-sm font-medium">{title}</p>
            <p className="mt-0.5 text-[13px] text-foreground/60">{desc}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  );

  return (
    <MotionConfig>
    <div className={embedded ? "w-full text-foreground" : "custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10"}>
      <div className={embedded ? "w-full" : "mx-auto w-full max-w-6xl"}>
        <header className={embedded ? "hidden" : "flex flex-wrap items-end justify-between gap-4"}>
          <div>
            <h1 className="flex items-baseline gap-2.5 text-2xl font-semibold tracking-[-0.02em]">
              {isDeveloper ? "Solicitações para você" : "Pedidos sob medida"}
              {requests.length > 0 && <span className="text-base font-normal tabular-nums text-foreground/50">{requests.length}</span>}
            </h1>
            <p className="mt-1 text-sm text-foreground/65">
              {isDeveloper ? "Briefings de clientes que escolheram o seu perfil." : "Sites feitos do zero para o seu negócio, do briefing à entrega."}
            </p>
          </div>
          {!isDeveloper && requests.length > 0 && (
            <Link href={newHref} className="flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90">
              <Plus className="h-4 w-4" /> Novo pedido
            </Link>
          )}
        </header>

        {error ? (
          <p role="alert" className="mt-8 rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{error}<button type="button" onClick={() => setRevision(n => n + 1)} className="ml-2 underline">Tentar novamente</button></p>
        ) : requests.length === 0 ? (
          isDeveloper ? (
            <div className="mt-8 flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><Users className="h-5 w-5" /></span>
              <h2 className="mt-4 text-sm font-semibold">Nenhuma solicitação ainda</h2>
              <p className="mt-1 max-w-sm text-[13px] text-foreground/60">Quando um cliente escolher seu perfil, o briefing aparece aqui. Um perfil completo, com foto, bio e especialidades, ajuda a ser escolhido.</p>
              <Link href="/profile" className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">Completar perfil <ArrowRight className="h-3.5 w-3.5" /></Link>
            </div>
          ) : (
            <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-8 grid grid-cols-1 overflow-hidden rounded-xl border border-surface-border md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
              <div className="flex flex-col justify-between gap-8 p-6 md:p-8">
                <div>
                  <h2 className="text-xl font-semibold tracking-[-0.01em]">Precisa de algo que não está no Marketplace?</h2>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-foreground/70">Descreva o site que você imagina. A equipe Susanoo ou um desenvolvedor da rede monta uma proposta só para você, sem compromisso.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={newHref} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-5 text-sm font-medium text-white transition-opacity hover:opacity-90">
                    Fazer meu pedido <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link href="/marketplace" className="inline-flex h-10 items-center rounded-lg px-4 text-sm text-foreground/60 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                    Ver sites prontos
                  </Link>
                </div>
              </div>
              <div className="border-t border-surface-border bg-foreground/[0.02] p-6 md:border-l md:border-t-0 md:p-8">
                <p className="mb-5 text-[13px] text-foreground/60">Como funciona</p>
                {HowItWorks}
              </div>
            </motion.section>
          )
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0">
              <div role="tablist" aria-label="Filtrar pedidos" className="flex gap-1 border-b border-surface-border">
                {([["all", "Todos"], ["open", "Em aberto"], ["closed", "Finalizados"]] as const).map(([key, label]) => {
                  const active = filter === key;
                  return (
                    <button key={key} type="button" role="tab" aria-selected={active} onClick={() => setFilter(key)} className={`relative flex h-10 items-center gap-2 px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}>
                      {label}
                      <span className="text-xs tabular-nums text-foreground/50">{counts[key]}</span>
                      {active && <motion.span layoutId="requests-filter" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                    </button>
                  );
                })}
              </div>

              {visible.length === 0 ? (
                <p className="py-16 text-center text-sm text-foreground/55">Nenhum pedido neste filtro.</p>
              ) : (
                <motion.ul layout className="mt-6 space-y-4">
                  <AnimatePresence initial={false} mode="popLayout">
                    {visible.map((request, i) => {
                      const status = STATUS[request.status] ?? { label: request.status, dot: "bg-foreground/30" };
                      const step = FLOW.indexOf(request.status as (typeof FLOW)[number]);
                      const cancelled = request.status === "cancelled";
                      return (
                        <motion.li
                          key={request.id}
                          layout
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 6) * 0.04, duration: 0.25 } }}
                          exit={{ opacity: 0, scale: 0.98 }}
                          className="rounded-xl border border-surface-border p-5 transition-colors hover:border-foreground/20"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h2 className="text-[15px] font-medium">{request.project_name}</h2>
                              <p className="mt-0.5 text-[13px] text-foreground/60">{request.business_type} · enviado em {new Date(request.created_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}</p>
                            </div>
                            <span className="flex items-center gap-1.5 text-[13px] text-foreground/70">
                              <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} aria-hidden="true" /> {status.label}
                            </span>
                          </div>

                          {!cancelled && step >= 0 && (
                            <div className="mt-4 grid grid-cols-6 gap-1" aria-label={`Etapa ${step + 1} de ${FLOW.length}`}>
                              {FLOW.map((s, idx) => (
                                <div key={s} className="h-1 overflow-hidden rounded-full bg-foreground/[0.07]">
                                  <motion.div className={`h-full rounded-full ${idx < step || request.status === "delivered" ? "bg-emerald-500" : "bg-accent"}`} initial={{ width: 0 }} animate={{ width: idx <= step ? "100%" : "0%" }} transition={{ duration: 0.5, delay: 0.1 + idx * 0.05 }} />
                                </div>
                              ))}
                            </div>
                          )}

                          <p className="mt-4 line-clamp-2 text-[13px] leading-relaxed text-foreground/60">{request.description}</p>

                          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground/60">
                            <span className="flex items-center gap-1.5">{request.assignment_type === "team" ? <Users className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}{request.assignment_type === "team" ? "Equipe Susanoo" : "Desenvolvedor escolhido"}</span>
                            {request.budget_range && <span className="flex items-center gap-1.5"><Wallet className="h-3.5 w-3.5" />{request.budget_range}</span>}
                            {request.desired_deadline && <span className="flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" />Prazo desejado: {new Date(`${request.desired_deadline}T12:00:00`).toLocaleDateString("pt-BR")}</span>}
                          </div>

                          {(status.next || request.chat_id) && (
                            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-surface-border pt-4">
                              <p className="text-[13px] text-foreground/70">{status.next && <><span className="text-foreground/50">Próximo passo: </span>{status.next}</>}</p>
                              {request.chat_id && (
                                <Link href={`/chat?chatId=${request.chat_id}`} className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[13px] ring-1 ring-surface-border transition-colors hover:bg-foreground/5">
                                  <MessageSquareText className="h-3.5 w-3.5" /> Abrir chat
                                </Link>
                              )}
                            </div>
                          )}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </motion.ul>
              )}
            </div>

            <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
              <div className="rounded-xl border border-surface-border p-4">
                <p className="mb-4 text-sm font-medium">Como funciona</p>
                {HowItWorks}
              </div>
              {!isDeveloper && <SupportCard compact />}
            </aside>
          </div>
        )}
      </div>
    </div>
    </MotionConfig>
  );
}
