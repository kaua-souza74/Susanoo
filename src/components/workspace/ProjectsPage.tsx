"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { ProjectFeedbackDialog, templateIdOf } from "@/components/workspace/ProjectFeedbackDialog";
import { BuyerGuide } from "@/components/workspace/BuyerGuide";
import { MyPlanCard } from "@/components/workspace/MyPlanCard";
import { RefundDialog } from "@/components/workspace/RefundDialog";
import { useRouter } from "next/navigation";
import { ArrowRight, ArrowUpRight, ExternalLink, MessageSquareText, PenLine, Search, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { emptyTaskProgress, loadTaskProgress, WORK_ITEMS_RLS_ENABLED, WORK_ITEMS_READ_ENABLED } from "@/lib/work-items/progress.mjs";
import { PageSkeleton } from "@/components/ui/skeleton";
import { isProjectCancelled } from "@/lib/project-stage";
import { PROCESS_STAGES, SupportCard, formatDate, stageIndexFor } from "@/components/workspace/ProjectAside";

const GUIDE_SEEN_KEY = "susanoo:buyer-guide-seen";

export default function MyPurchasesPage() {
    const [projects, setProjects] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState("");
    const isDeveloper = false; // /projects agora é sempre "Minhas compras".
    const [progressByProject, setProgressByProject] = useState<Map<string, ReturnType<typeof emptyTaskProgress>>>(new Map());
    const [progressError, setProgressError] = useState<string | null>(null);
    const [projectError, setProjectError] = useState<string | null>(null);
    const [refreshCount, setRefreshCount] = useState(0);
    const [filter, setFilter] = useState<"all" | "active" | "done">("all");
    // Avaliação depois da compra: quais projetos já foram avaliados e qual está aberto agora.
    const [rated, setRated] = useState<Set<string>>(new Set());
    const [rating, setRating] = useState<{ id: string; name: string; description?: string | null; developer_id?: string | null } | null>(null);
    const [now] = useState(() => Date.now());
    // O guia abre sozinho até a pessoa fechar uma vez; depois fica a um clique.
    const [guideOpen, setGuideOpen] = useState(false);
    const [refundOpen, setRefundOpen] = useState(false);
    const closeRefund = useCallback(() => setRefundOpen(false), []);
    useEffect(() => {
        queueMicrotask(() => {
            try { setGuideOpen(window.localStorage.getItem(GUIDE_SEEN_KEY) !== "1"); } catch { setGuideOpen(true); }
            if (new URLSearchParams(window.location.search).get("reembolso") === "1") setRefundOpen(true);
        });
    }, []);
    const toggleGuide = () => {
        if (guideOpen) try { window.localStorage.setItem(GUIDE_SEEN_KEY, "1"); } catch { /* sem armazenamento, o guia só abre de novo */ }
        setGuideOpen(!guideOpen);
    };
    useEffect(() => {
        let active = true;
        supabase.from("service_feedback").select("project_id").then(({ data }) => {
            if (active && data) setRated(new Set(data.map((row: { project_id: string | null }) => String(row.project_id))));
        });
        return () => { active = false; };
    }, []);
    const router = useRouter();

    useEffect(() => {
      const fetchData = async () => {
          setLoading(true);
          setProjectError(null);
          setProgressError(null);
          try {
          const { data: { session } } = await supabase.auth.getSession();
          if (!session) {
             router.push("/login");
             setLoading(false);
             return;
          }


          const { data: projs, error: projectsError } = await supabase
            .from('projects')
            .select('*')
            // Esta página é "Minhas compras" para todos: só o que a pessoa comprou.
            // Projetos em que ela trabalha como dev ficam em Pedidos (/orders).
            .eq('client_id', session.user.id)
            .order('created_at', { ascending: false });

          if (projectsError) {
            setProjectError("Não foi possível carregar seus projetos.");
            setProjects([]);
            setProgressByProject(new Map());
            setLoading(false);
            return;
          }

          const ownedProjects = projs ?? [];
          setProjects(ownedProjects);
          if (!WORK_ITEMS_READ_ENABLED) {
            setProgressByProject(new Map());
          } else {
            try {
              setProgressByProject(await loadTaskProgress(supabase, ownedProjects.map((project) => project.id)));
            } catch {
              setProgressError("Não foi possível carregar o progresso dos projetos.");
              setProgressByProject(new Map());
            }
          }
          setLoading(false);
          } catch {
            setProjectError("Não foi possível carregar seus projetos. Tente novamente.");
            setProjects([]);
            setProgressByProject(new Map());
            setLoading(false);
          }
      };

      fetchData();

      const channel = supabase.channel('client_purchases_sync')
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'projects' }, () => {
              fetchData();
          });
      if (WORK_ITEMS_RLS_ENABLED) {
        channel
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks' }, () => fetchData())
          .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks' }, () => fetchData());
      }
      const sub = channel.subscribe();

      const onVisible = () => { if (document.visibilityState === "visible") fetchData(); };
      document.addEventListener("visibilitychange", onVisible);

      return () => { document.removeEventListener("visibilitychange", onVisible); supabase.removeChannel(sub) };
    }, [router, refreshCount]);

    if (loading) return <PageSkeleton variant="projects" />;

    const progressAvailable = WORK_ITEMS_READ_ENABLED && !progressError;
    const progressFor = (projectId: string) => progressByProject.get(projectId) ?? emptyTaskProgress();
    const statusOf = (project: any): ProjectStatus => {
        const progress = progressFor(project.id);
        if (isProjectCancelled(project)) return "cancelled";
        if (project.deploy_url) return "live";
        if (progressAvailable && progress.hasTasks && progress.progressPercent === 100) return "done";
        if (progressAvailable && progress.hasTasks) return "progress";
        return "waiting";
    };
    const counts = {
        all: projects.length,
        active: projects.filter(project => ["waiting", "progress"].includes(statusOf(project))).length,
        done: projects.filter(project => ["done", "live"].includes(statusOf(project))).length,
    };
    const filtered = projects
        .filter(p => (p.name || "").toLowerCase().includes(search.toLowerCase()))
        .filter(p => filter === "all" ? true : filter === "active" ? ["waiting", "progress"].includes(statusOf(p)) : ["done", "live"].includes(statusOf(p)));
    const filters: { key: typeof filter; label: string; count: number }[] = [
        { key: "all", label: "Todos", count: counts.all },
        { key: "active", label: "Em andamento", count: counts.active },
        { key: "done", label: "Concluídos", count: counts.done },
    ];
    const ctaHref = isDeveloper ? "/dashboard" : "/marketplace";
    const featured = projects.find(p => !p.deploy_url && !isProjectCancelled(p)) ?? projects.find(p => !isProjectCancelled(p)) ?? null;

    const activeProjects = projects.filter(p => !isProjectCancelled(p));

    return (
        <MotionConfig>
        <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
            <div className="mx-auto flex w-full max-w-6xl flex-col">
                <header className="flex flex-wrap items-end justify-between gap-4">
                    <div>
                        <h1 className="flex items-baseline gap-2.5 text-2xl font-semibold tracking-[-0.02em]">
                            {isDeveloper ? "Meus projetos" : "Minhas compras"}
                            {projects.length > 0 && <span className="text-base font-normal tabular-nums text-foreground/50">{projects.length}</span>}
                        </h1>
                        <p className="mt-1 text-sm text-foreground/65">
                            {isDeveloper ? "Projetos atribuídos a você e o andamento de cada um." : "Seus sites, o andamento de cada um e a conversa com a equipe."}
                        </p>
                    </div>
                    {projects.length > 0 && (
                        <Link href={ctaHref} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground">
                            {isDeveloper ? "Abrir dashboard" : "Explorar Marketplace"} <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                    )}
                </header>

                {featured && (() => {
                    const fp = progressFor(featured.id);
                    const fHasTasks = progressAvailable && fp.hasTasks;
                    const idx = stageIndexFor(featured, fHasTasks, fp.progressPercent);
                    const stage = PROCESS_STAGES[idx];
                    const fLive = featured.deploy_url ? (featured.deploy_url.startsWith("http") ? featured.deploy_url : `https://${featured.deploy_url}`) : null;
                    return (
                        <motion.section
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                            aria-label="Projeto em destaque"
                            className="mt-8 grid grid-cols-1 overflow-hidden rounded-xl border border-surface-border md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
                        >
                            <Link href={`/timeline?project=${featured.id}`} className="group relative block aspect-[16/10] overflow-hidden bg-foreground/[0.03] md:aspect-auto md:min-h-[18rem]">
                                {featured.cover_url ? (
                                    <ProgressiveImage src={featured.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
                                ) : (
                                    <div className="absolute inset-0 flex items-center justify-center text-5xl font-semibold uppercase text-foreground/10">{featured.name.substring(0, 2)}</div>
                                )}
                            </Link>
                            <div className="flex flex-col p-6 md:p-7">
                                <p className="text-xs text-foreground/55">{fLive ? "Seu site mais recente" : "Em andamento"}{formatDate(featured.created_at) ? ` · comprado em ${formatDate(featured.created_at)}` : ""}</p>
                                <h2 className="mt-1.5 text-xl font-semibold tracking-[-0.01em]">{featured.name}</h2>

                                <div className="mt-6">
                                    <div className="flex items-baseline justify-between text-[13px]">
                                        <span>{stage ? <>Etapa {idx + 1} de {PROCESS_STAGES.length} · <span className="text-foreground/60">{stage.label}</span></> : "Publicado"}</span>
                                        {fHasTasks && <span className="tabular-nums text-foreground/60">{fp.progressPercent}%</span>}
                                    </div>
                                    <div className="mt-2.5 grid grid-cols-5 gap-1">
                                        {PROCESS_STAGES.map((s, i) => (
                                            <div key={s.label} className="h-1 overflow-hidden rounded-full bg-foreground/[0.07]">
                                                <motion.div className={`h-full rounded-full ${i < idx ? "bg-emerald-500" : "bg-accent"}`} initial={{ width: 0 }} animate={{ width: i < idx ? "100%" : i === idx ? "35%" : "0%" }} transition={{ duration: 0.6, delay: 0.2 + i * 0.07 }} />
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                {stage && (
                                    <p className="mt-5 text-[13px] leading-relaxed text-foreground/60">
                                        <span className="text-foreground/55">Próximo passo: </span>{stage.you}
                                    </p>
                                )}

                                <div className="mt-auto flex flex-wrap gap-2 pt-6">
                                    <Link href={`/timeline?project=${featured.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
                                        Acompanhar <ArrowRight className="h-3.5 w-3.5" />
                                    </Link>
                                    <Link href={`/projects/${featured.id}/customize`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/80 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                                        <PenLine className="h-3.5 w-3.5" /> Personalizar site
                                    </Link>
                                    <Link href="/chat" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/70 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                                        <MessageSquareText className="h-3.5 w-3.5" /> Mensagens
                                    </Link>
                                    {fLive && (
                                        <a href={fLive} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/70 ring-1 ring-surface-border transition-colors hover:bg-foreground/5 hover:text-foreground">
                                            Ver site <ArrowUpRight className="h-3.5 w-3.5" />
                                        </a>
                                    )}
                                </div>
                            </div>
                        </motion.section>
                    );
                })()}

                {projects.length > 0 && !isDeveloper && (
                    <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
                        <dl className="grid grid-cols-3 divide-x divide-surface-border rounded-xl border border-surface-border">
                            {[
                                { label: "Sites", value: counts.all },
                                { label: "Em andamento", value: progressAvailable ? counts.active : "—" },
                                { label: "Publicados", value: projects.filter(p => p.deploy_url && !isProjectCancelled(p)).length },
                            ].map(item => (
                                <div key={item.label} className="px-5 py-4">
                                    <dt className="text-xs text-foreground/60">{item.label}</dt>
                                    <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-[-0.02em]">{item.value}</dd>
                                </div>
                            ))}
                        </dl>
                        <SupportCard compact />
                    </div>
                )}

                {projects.length > 0 && (
                    <section aria-label="Guia da sua compra" className="mt-4 rounded-xl border border-surface-border px-5 py-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="text-sm font-semibold">Como aproveitar sua compra</h2>
                            <div className="flex gap-2">
                                {!guideOpen && activeProjects.length > 0 && <button type="button" onClick={() => setRefundOpen(true)} className="h-8 rounded-lg px-3 text-[13px] text-foreground/70 hover:bg-foreground/5 hover:text-foreground">Pedir reembolso</button>}
                                <button type="button" onClick={toggleGuide} aria-expanded={guideOpen} className="h-8 rounded-lg px-3 text-[13px] ring-1 ring-surface-border hover:bg-foreground/5">{guideOpen ? "Entendi, fechar" : "Ver o guia"}</button>
                            </div>
                        </div>
                        {guideOpen && <div className="mt-5 pb-1"><BuyerGuide projectId={featured?.id} onRefund={activeProjects.length > 0 ? () => setRefundOpen(true) : undefined} /></div>}
                    </section>
                )}
                {activeProjects.length > 0 && <div className="mt-4"><MyPlanCard projects={activeProjects} /></div>}

                {projects.length > 0 && (
                    <div className="mt-10 flex flex-col gap-3 border-b border-surface-border sm:flex-row sm:items-end sm:justify-between">
                        <div role="tablist" aria-label="Filtrar projetos" className="flex gap-1">
                            {filters.map(item => {
                                const active = filter === item.key;
                                return (
                                    <button
                                        key={item.key}
                                        type="button"
                                        role="tab"
                                        aria-selected={active}
                                        onClick={() => setFilter(item.key)}
                                        className={`relative flex h-10 items-center gap-2 px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}
                                    >
                                        {item.label}
                                        <span className="text-xs tabular-nums text-foreground/50">{progressAvailable || item.key === "all" ? item.count : "—"}</span>
                                        {active && <motion.span layoutId="purchases-filter" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                                    </button>
                                );
                            })}
                        </div>
                        <label className="relative mb-2 block w-full sm:w-64">
                            <span className="sr-only">Buscar</span>
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-foreground/50" />
                            <input
                                type="search"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Buscar"
                                className="h-9 w-full rounded-lg bg-foreground/[0.05] pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-foreground/50 focus:bg-foreground/[0.08]"
                            />
                        </label>
                    </div>
                )}

                <div className="mt-6 space-y-3">
                    {projectError && <p role="alert" className="rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{projectError} <button type="button" className="ml-1 underline" onClick={() => setRefreshCount((count) => count + 1)}>Tentar novamente</button></p>}
                    {progressError && <p role="alert" className="rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{progressError} <button type="button" className="ml-1 underline" onClick={() => setRefreshCount((count) => count + 1)}>Tentar novamente</button></p>}
                    {!WORK_ITEMS_READ_ENABLED && !projectError && projects.length > 0 && <p role="status" className="rounded-lg border border-amber-500/20 p-3 text-sm text-amber-600">O progresso ficará disponível após a verificação do acesso protegido às tarefas.</p>}
                </div>

                {projectError ? null : projects.length === 0 ? (
                    <div className="mt-6 flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-20 text-center">
                        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><ShoppingBag className="h-5 w-5" /></span>
                        <h2 className="mt-4 text-sm font-semibold">{isDeveloper ? "Nenhum projeto atribuído ainda" : "Você ainda não tem sites"}</h2>
                        <p className="mt-1 max-w-sm text-[13px] text-foreground/60">{isDeveloper ? "Projetos vinculados ao seu perfil aparecem aqui." : "Escolha um site no Marketplace. Depois da compra, você acompanha o desenvolvimento por aqui."}</p>
                        <Link href={ctaHref} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
                            {isDeveloper ? "Abrir dashboard" : "Ver Marketplace"} <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                ) : filtered.length === 0 ? (
                    <p className="py-16 text-center text-sm text-foreground/55">{search ? <>Nada encontrado para &ldquo;{search}&rdquo;.</> : "Nenhum projeto neste filtro."}</p>
                ) : (
                    <motion.ul layout className="mt-4 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                        <AnimatePresence initial={false} mode="popLayout">
                        {filtered.map((proj, i) => {
                            const progress = progressFor(proj.id);
                            const status = statusOf(proj);
                            const meta = STATUS_META[status];
                            const liveUrl = proj.deploy_url ? (proj.deploy_url.startsWith("http") ? proj.deploy_url : `https://${proj.deploy_url}`) : null;
                            return (
                                <motion.li
                                    key={proj.id}
                                    layout
                                    initial={{ opacity: 0, y: 10 }}
                                    animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04, duration: 0.3, ease: [0.22, 1, 0.36, 1] } }}
                                    exit={{ opacity: 0, scale: 0.98 }}
                                    className="group relative"
                                >
                                    <Link href={`/timeline?project=${proj.id}`} className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50">
                                        <div className="aspect-[16/10] overflow-hidden rounded-xl border border-surface-border bg-foreground/[0.03] transition-colors group-hover:border-foreground/25">
                                            {proj.cover_url ? (
                                                <ProgressiveImage src={proj.cover_url} alt="" className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]" />
                                            ) : (
                                                <div className="flex h-full items-center justify-center text-3xl font-semibold uppercase text-foreground/10">{proj.name.substring(0, 2)}</div>
                                            )}
                                        </div>
                                        <div className="mt-3 flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <h2 className="truncate text-[15px] font-medium" title={proj.name}>{proj.name}</h2>
                                                <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-foreground/65">
                                                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
                                                    {status === "live" || status === "cancelled" ? meta.label : PROCESS_STAGES[stageIndexFor(proj, status === "progress" || status === "done", progress.progressPercent)]?.label ?? meta.label}{status === "progress" && ` · ${progress.progressPercent}%`}
                                                </p>
                                            </div>
                                            {proj.created_at && (
                                                <span className="shrink-0 pt-0.5 text-xs text-foreground/50">
                                                    {new Date(proj.created_at).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "")}
                                                </span>
                                            )}
                                        </div>
                                        {status === "progress" && (
                                            <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-foreground/[0.07]" role="progressbar" aria-valuenow={progress.progressPercent} aria-valuemin={0} aria-valuemax={100} aria-label={`Progresso de ${proj.name}`}>
                                                <motion.div className="h-full rounded-full bg-accent" initial={{ width: 0 }} animate={{ width: `${progress.progressPercent}%` }} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1], delay: 0.15 + Math.min(i, 8) * 0.04 }} />
                                            </div>
                                        )}
                                    </Link>
                                    <div className="absolute right-2 top-2 flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100">
                                        {status !== "cancelled" && <Link href={`/projects/${proj.id}/customize`} aria-label={`Personalizar ${proj.name}`} title="Personalizar site" className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80">
                                            <PenLine className="h-4 w-4" />
                                        </Link>}
                                        <Link href="/chat" aria-label={`Mensagens sobre ${proj.name}`} title="Mensagens" className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80">
                                            <MessageSquareText className="h-4 w-4" />
                                        </Link>
                                        {liveUrl && (
                                            <a href={liveUrl} target="_blank" rel="noopener noreferrer" aria-label={`Abrir ${proj.name} no ar`} title="Abrir site" className="flex h-8 w-8 items-center justify-center rounded-lg bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-black/80">
                                                <ExternalLink className="h-4 w-4" />
                                            </a>
                                        )}
                                    </div>
                                    {!rated.has(proj.id) && (status === "done" || status === "live" || (templateIdOf(proj) && proj.created_at && now - new Date(proj.created_at).getTime() > 7 * 86_400_000)) && (
                                        <button type="button" onClick={() => setRating(proj)} className="mt-2 flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-accent ring-1 ring-accent/30 transition-colors hover:bg-accent/10">
                                            Avaliar este projeto
                                        </button>
                                    )}
                                </motion.li>
                            );
                        })}
                        </AnimatePresence>
                    </motion.ul>
                )}
                {refundOpen && activeProjects.length > 0 && <RefundDialog projects={activeProjects} onClose={closeRefund} />}
                {rating && <ProjectFeedbackDialog project={rating} open onClose={() => setRating(null)} onSent={() => { setRated((set) => new Set(set).add(rating.id)); setRating(null); }} />}
            </div>
        </div>
        </MotionConfig>
    );
}

type ProjectStatus = "waiting" | "progress" | "done" | "live" | "cancelled";

const STATUS_META: Record<ProjectStatus, { label: string; dot: string }> = {
    waiting: { label: "Aguardando início", dot: "bg-foreground/30" },
    progress: { label: "Em desenvolvimento", dot: "bg-accent" },
    done: { label: "Concluído", dot: "bg-emerald-500" },
    live: { label: "Publicado", dot: "bg-emerald-500" },
    cancelled: { label: "Cancelado · compra estornada", dot: "bg-red-500" },
};
