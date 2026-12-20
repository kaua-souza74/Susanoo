"use client";
import { SelectMenu } from "@/components/ui/select-menu";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect, useRef, useState, Suspense, type KeyboardEvent } from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, FolderKanban, LoaderCircle, MessageSquareText, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import { isProjectCancelled } from "@/lib/project-stage";
import { AiSummaryCard } from "@/components/AiSummaryCard";
import { PROCESS_STAGES, SupportCard, formatBRL, formatDate, stageIndexFor } from "@/components/workspace/ProjectAside";
import { useRouter, useSearchParams } from "next/navigation";
import { getProfileWorkspaceRole } from "@/lib/commerce/account-role";
import { calculateTaskProgress, loadProjectWorkItems, WORK_ITEMS_RLS_ENABLED, WORK_ITEMS_READ_ENABLED } from "@/lib/work-items/progress.mjs";

type TabType = "overview" | "timeline" | "tasks";

type Task = {
  id: string;
  title: string;
  status: 'todo' | 'doing' | 'review' | 'done';
  created_at: string;
};

function IntegratedTimelineContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [projects, setProjects] = useState<any[]>([]);
  const [selectedProject, setSelectedProject] = useState<any | null>(null);
  const [steps, setSteps] = useState<any[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [activeTab, setActiveTab] = useState<TabType>("overview");
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [requestedSuccess, setRequestedSuccess] = useState(false);
  const [workspaceRole, setWorkspaceRole] = useState<"client" | "developer">("client");
  const [userId, setUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const [newTask, setNewTask] = useState("");
  const [newStep, setNewStep] = useState({ title: "", date: "", description: "" });
  const [dataError, setDataError] = useState<string | null>(null);
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const projectPickerRef = useRef<HTMLDivElement>(null);
  const projectPickerTriggerRef = useRef<HTMLButtonElement>(null);
  const projectOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const fetchProjectDetails = async (projectId: string) => {
    if (!WORK_ITEMS_READ_ENABLED) {
      setSteps([]);
      setTasks([]);
      return;
    }

    try {
      const data = await loadProjectWorkItems(supabase, [projectId]);
      setDataError(null);
      setSteps(data.timeline_steps);
      setTasks(data.tasks);
    } catch {
      setDataError("Não foi possível carregar as tarefas ou etapas deste projeto.");
      setSteps([]);
      setTasks([]);
      return;
    }
  };

  const fetchProjectsAndData = async () => {
    setLoading(true);
    setDataError(null);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      router.push("/login");
      setLoading(false);
      return;
    }

    setUserId(session.user.id);
    const role = await getProfileWorkspaceRole(session.user.id);
    const accountRole = role === "developer" ? "developer" : "client";
    setWorkspaceRole(accountRole);

    const { data: projs, error: projectsError } = await supabase
      .from('projects')
      .select('*')
      // RLS authorizes project rows; this OR only narrows results to the
      // authenticated account's client/developer membership.
      .or(`client_id.eq.${session.user.id},developer_id.eq.${session.user.id}`)
      .order('created_at', { ascending: false });

    if (projectsError) {
      setDataError("Não foi possível carregar os projetos da sua conta.");
      setProjects([]);
      setSelectedProject(null);
      setSteps([]);
      setTasks([]);
      setLoading(false);
      return;
    }

    if (projs && projs.length > 0) {
      setProjects(projs);

      const paramProjId = searchParams.get('project');
      const targetProj = (paramProjId && projs.find(p => p.id === paramProjId)) || projs[0];
      setSelectedProject(targetProj);
      await fetchProjectDetails(targetProj.id);
    } else {
      setProjects([]);
      setSelectedProject(null);
      setSteps([]);
      setTasks([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchProjectsAndData();
  }, [searchParams]);

  useEffect(() => {
    if (!selectedProject?.id || !WORK_ITEMS_RLS_ENABLED) return;

    const timelineChannel = supabase.channel(`timeline-realtime-${selectedProject.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'timeline_steps', filter: `project_id=eq.${selectedProject.id}` }, () => {
        fetchProjectDetails(selectedProject.id);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'timeline_steps', filter: `project_id=eq.${selectedProject.id}` }, () => {
        fetchProjectDetails(selectedProject.id);
      })
      .subscribe();

    const tasksChannel = supabase.channel(`tasks-realtime-${selectedProject.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks', filter: `project_id=eq.${selectedProject.id}` }, () => {
        fetchProjectDetails(selectedProject.id);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `project_id=eq.${selectedProject.id}` }, () => {
        fetchProjectDetails(selectedProject.id);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(timelineChannel);
      supabase.removeChannel(tasksChannel);
    };
  }, [selectedProject?.id]);

  useEffect(() => {
    if (!selectedProject?.id || !WORK_ITEMS_READ_ENABLED) return;
    const onVisible = () => { if (document.visibilityState === "visible") fetchProjectDetails(selectedProject.id); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [selectedProject?.id]);

  const handleProjectChange = async (projId: string) => {
    const proj = projects.find(p => p.id === projId);
    if (!proj) return;
    setSelectedProject(proj);
    setRequestedSuccess(false);
    await fetchProjectDetails(proj.id);
  };

  const selectedProjectIndex = projects.findIndex((project) => project.id === selectedProject?.id);

  useEffect(() => {
    if (!projectPickerOpen || selectedProjectIndex < 0) return;
    projectOptionRefs.current[selectedProjectIndex]?.focus();
  }, [projectPickerOpen, selectedProjectIndex]);

  const handleProjectPickerKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const optionIndex = projectOptionRefs.current.findIndex((option) => option === document.activeElement);
    const currentIndex = optionIndex >= 0 ? optionIndex : Math.max(selectedProjectIndex, 0);

    if (!projectPickerOpen && ["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      setProjectPickerOpen(true);
      return;
    }

    if (!projectPickerOpen) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const nextIndex = (currentIndex + direction + projects.length) % projects.length;
      projectOptionRefs.current[nextIndex]?.focus();
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const nextIndex = event.key === "Home" ? 0 : projects.length - 1;
      projectOptionRefs.current[nextIndex]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setProjectPickerOpen(false);
      projectPickerTriggerRef.current?.focus();
    }
  };

  /** Alterações do desenvolvedor responsável (etapa, cronograma e tarefas) passam pelo servidor. */
  const manage = async (key: string, payload: Record<string, unknown>) => {
    if (!selectedProject) return false;
    setSaving(key);
    setDataError(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("/api/work-items/manage", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${session?.access_token ?? ""}` },
        body: JSON.stringify({ project_id: selectedProject.id, ...payload }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Não foi possível salvar.");
      if (payload.action === "stage") {
        const { ok: _ok, ...stageFields } = json;
        void _ok;
        const updated = { ...selectedProject, ...stageFields };
        setSelectedProject(updated);
        setProjects(prev => prev.map(p => (p.id === updated.id ? updated : p)));
      } else {
        await fetchProjectDetails(selectedProject.id);
      }
      return true;
    } catch (e) {
      setDataError(e instanceof Error ? e.message : "Não foi possível salvar.");
      return false;
    } finally {
      setSaving(null);
    }
  };

  const handleRequestTimeline = async () => {
    if (!selectedProject) return;
    setRequesting(true);

    const { error } = await supabase
      .from('projects')
      .update({ timeline_requested: true })
      .eq('id', selectedProject.id);

    if (!error) {
      setSelectedProject({ ...selectedProject, timeline_requested: true });
      setProjects(projects.map(p => p.id === selectedProject.id ? { ...p, timeline_requested: true } : p));
      setRequestedSuccess(true);
      setDataError(null);
    } else {
      setDataError("Não foi possível enviar a solicitação de cronograma.");
    }
    setRequesting(false);
  };

  if (loading) return <PageSkeleton variant="timeline" />;

  if (dataError && projects.length === 0) {
    return <div role="alert" className="flex min-h-[70vh] flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-sm text-red-500">{dataError}<button onClick={fetchProjectsAndData} className="underline">Tentar novamente</button></div>;
  }

  if (projects.length === 0) {
    const isClient = workspaceRole === "client";
    return (
      <div className="flex min-h-[80vh] w-full flex-1 items-center justify-center bg-background p-6 text-foreground">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex w-full max-w-md flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-16 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-foreground/[0.06] text-foreground/55"><FolderKanban className="h-5 w-5" /></span>
          <h2 className="mt-4 text-sm font-semibold">{isClient ? "Nenhum projeto em andamento" : "Nenhum projeto atribuído"}</h2>
          <p className="mt-1 max-w-sm text-[13px] text-foreground/60">
            {isClient ? "Depois de comprar um site, você acompanha cada etapa do desenvolvimento por aqui." : "Os projetos atribuídos a você aparecem aqui."}
          </p>
          <button onClick={() => router.push(isClient ? "/marketplace" : "/dashboard")} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background transition-opacity hover:opacity-90">
            {isClient ? "Ver Marketplace" : "Abrir dashboard"} <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </motion.div>
      </div>
    );
  }

  const taskProgress = calculateTaskProgress(tasks);
  const currentStep = steps.find(s => s.status === 'current') || steps.find(s => s.status === 'upcoming');
  const computedPct = taskProgress.progressPercent;
  const getTasksByStatus = (status: Task['status']) => tasks.filter(t => t.status === status);
  const tasksAvailable = WORK_ITEMS_READ_ENABLED && !dataError;
  const liveUrl = selectedProject?.deploy_url ? (selectedProject.deploy_url.startsWith('http') ? selectedProject.deploy_url : `https://${selectedProject.deploy_url}`) : null;

  const cancelled = isProjectCancelled(selectedProject);
  const statusLine = cancelled ? "Cancelado" : liveUrl
    ? "Publicado"
    : !tasksAvailable
      ? "Progresso indisponível"
      : taskProgress.hasTasks && computedPct === 100
        ? "Desenvolvimento concluído"
        : taskProgress.hasTasks
          ? `Em desenvolvimento · ${computedPct}%`
          : stageIndexFor(selectedProject, false, 0) > 0
            ? `Em ${PROCESS_STAGES[stageIndexFor(selectedProject, false, 0)]?.label.toLowerCase() ?? "andamento"}`
            : "Aguardando início";
  const canManage = !!selectedProject && !!userId && selectedProject.developer_id === userId && !cancelled;

  const tabs: { key: TabType; label: string; count?: number | string }[] = [
    { key: "overview", label: "Visão geral" },
    { key: "timeline", label: "Cronograma", count: steps.length || undefined },
    { key: "tasks", label: "Tarefas", count: tasksAvailable ? (tasks.length || undefined) : "—" },
  ];

  const processIndex = stageIndexFor(selectedProject, taskProgress.hasTasks && tasksAvailable, computedPct);

  return (
    <MotionConfig>
    <div className="custom-scrollbar w-full flex-1 overflow-y-auto bg-background px-4 pb-24 pt-8 text-foreground sm:px-8 md:pt-10">
      <div className="mx-auto w-full max-w-6xl">

        {dataError && <p role="alert" className="mb-4 rounded-lg border border-red-500/20 p-3 text-sm text-red-500">{dataError} <button onClick={() => selectedProject && fetchProjectDetails(selectedProject.id)} className="ml-1 underline">Tentar novamente</button></p>}
        {!WORK_ITEMS_READ_ENABLED && <p role="status" className="mb-4 rounded-lg border border-amber-500/20 p-3 text-sm text-amber-600">Tarefas, etapas e progresso ficarão disponíveis após a verificação do acesso protegido aos itens do projeto.</p>}

        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            {projects.length > 1 ? (
              <div
                ref={projectPickerRef}
                className="relative"
                onKeyDown={handleProjectPickerKeyDown}
                onBlur={(event) => {
                  const nextTarget = event.relatedTarget;
                  if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) setProjectPickerOpen(false);
                }}
              >
                <button
                  ref={projectPickerTriggerRef}
                  type="button"
                  aria-label={`Projeto selecionado: ${selectedProject?.name || "Nenhum"}. Alterar projeto`}
                  aria-haspopup="listbox"
                  aria-expanded={projectPickerOpen}
                  aria-controls="timeline-project-options"
                  onClick={() => setProjectPickerOpen((open) => !open)}
                  className="-ml-2 flex max-w-full items-center gap-2 rounded-lg px-2 py-0.5 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
                >
                  <h1 className="truncate text-2xl font-semibold tracking-[-0.02em]">{selectedProject?.name}</h1>
                  <ChevronDown className={`h-4 w-4 shrink-0 text-foreground/55 transition-transform duration-200 ${projectPickerOpen ? "rotate-180" : ""}`} />
                </button>
                <AnimatePresence>
                  {projectPickerOpen && (
                    <motion.div
                      id="timeline-project-options"
                      role="listbox"
                      aria-label="Projetos disponíveis"
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.15 }}
                      className="absolute left-0 top-[calc(100%+0.375rem)] z-30 max-h-72 w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-surface-border bg-background p-1 shadow-[0_16px_40px_rgba(0,0,0,0.4)]"
                    >
                      {projects.map((project, index) => {
                        const isSelected = project.id === selectedProject?.id;
                        return (
                          <button
                            key={project.id}
                            ref={(element) => { projectOptionRefs.current[index] = element; }}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            tabIndex={-1}
                            onClick={() => {
                              setProjectPickerOpen(false);
                              projectPickerTriggerRef.current?.focus();
                              void handleProjectChange(project.id);
                            }}
                            className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:bg-foreground/5 focus-visible:outline-none ${isSelected ? "text-foreground" : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground"}`}
                          >
                            <span className="min-w-0 truncate">{project.name}</span>
                            {isSelected && <Check className="h-4 w-4 shrink-0" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              <h1 className="truncate text-2xl font-semibold tracking-[-0.02em]">{selectedProject?.name}</h1>
            )}
            <p className="mt-1 flex items-center gap-1.5 text-sm text-foreground/65">
              <span className={`h-1.5 w-1.5 rounded-full ${cancelled ? "bg-red-500" : liveUrl || computedPct === 100 ? "bg-emerald-500" : taskProgress.hasTasks ? "bg-accent" : "bg-foreground/30"}`} aria-hidden="true" />
              {statusLine}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => router.push('/chat')} className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground">
              <MessageSquareText className="h-4 w-4" /> Mensagens
            </button>
            {liveUrl && (
              <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] text-foreground/60 transition-colors hover:bg-foreground/5 hover:text-foreground">
                Ver site <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </header>

        {canManage && selectedProject && <div className="mt-5"><AiSummaryCard key={selectedProject.id} target={{ project: selectedProject.id }} asDeveloper /></div>}

        {cancelled && (
          <p role="status" className="mt-6 rounded-xl border border-red-500/25 bg-red-500/[0.05] p-4 text-sm text-foreground/75">
            Este projeto foi cancelado porque a compra foi estornada. As conversas e os arquivos continuam guardados.
          </p>
        )}

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
        <div role="tablist" aria-label="Seções do projeto" className="flex gap-1 border-b border-surface-border">
          {tabs.map(tab => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex h-10 items-center gap-2 px-3 text-sm transition-colors ${active ? "text-foreground" : "text-foreground/60 hover:text-foreground/80"}`}
              >
                {tab.label}
                {tab.count !== undefined && <span className="text-xs tabular-nums text-foreground/50">{tab.count}</span>}
                {active && <motion.span layoutId="timeline-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-foreground" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
        <motion.div key={activeTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="mt-8">

        {activeTab === "overview" && (
          <div className="space-y-10">
            {!cancelled && <section>
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="text-[13px] text-foreground/60">Etapa atual</h2>
                {taskProgress.hasTasks && tasksAvailable && <span className="text-[13px] tabular-nums text-foreground/60">{taskProgress.completedTasks} de {taskProgress.totalTasks} tarefas · {computedPct}%</span>}
              </div>
              <div className="mt-3 grid grid-cols-5 gap-1.5">
                {PROCESS_STAGES.map((stage, i) => (
                  <div key={stage.label} className="h-1.5 overflow-hidden rounded-full bg-foreground/[0.07]">
                    <motion.div
                      className={`h-full rounded-full ${i < processIndex ? "bg-emerald-500" : "bg-accent"}`}
                      initial={{ width: 0 }}
                      animate={{ width: i < processIndex ? "100%" : i === processIndex ? `${Math.max(taskProgress.hasTasks && i === 2 ? computedPct : 0, 12)}%` : "0%" }}
                      transition={{ duration: 0.6, delay: i * 0.08, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </div>
                ))}
              </div>
              {processIndex < PROCESS_STAGES.length ? (
                <div className="mt-5 rounded-xl border border-surface-border p-5">
                  <p className="text-xs text-foreground/55">Etapa {processIndex + 1} de {PROCESS_STAGES.length}</p>
                  <p className="mt-1 text-lg font-medium">{PROCESS_STAGES[processIndex]!.label}</p>
                  <p className="mt-1 text-sm text-foreground/60">{PROCESS_STAGES[processIndex]!.what}</p>
                  {canManage ? (
                    <div className="mt-4 border-t border-surface-border pt-4">
                      <p className="text-[13px] text-foreground/60">Mover projeto para a etapa. O cliente vê a mudança na hora.</p>
                      <div role="radiogroup" aria-label="Etapa do projeto" className="mt-3 flex flex-wrap gap-1.5">
                        {PROCESS_STAGES.map((stage, i) => {
                          const active = i === processIndex;
                          return (
                            <button
                              key={stage.label}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              disabled={saving === "stage"}
                              onClick={() => { if (!active) void manage("stage", { action: "stage", stage: i }); }}
                              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] transition-colors disabled:opacity-60 ${active ? "bg-accent font-medium text-white" : i < processIndex ? "text-emerald-600 ring-1 ring-emerald-500/30 hover:bg-emerald-500/5 dark:text-emerald-400" : "text-foreground/70 ring-1 ring-surface-border hover:text-foreground"}`}
                            >
                              {i < processIndex && <Check className="h-3 w-3" />}
                              {stage.label}
                            </button>
                          );
                        })}
                        {saving === "stage" && <LoaderCircle className="ml-1 h-4 w-4 self-center animate-spin text-foreground/50" />}
                      </div>
                    </div>
                  ) : (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-surface-border pt-4">
                    <p className="text-[13px] text-foreground/70"><span className="text-foreground/55">Com você: </span>{PROCESS_STAGES[processIndex]!.you}</p>
                    <button onClick={() => router.push('/chat')} className="flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-white transition-opacity hover:opacity-90">
                      <MessageSquareText className="h-3.5 w-3.5" /> Enviar pelo chat
                    </button>
                  </div>
                  )}
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border p-5">
                  <div>
                    <p className="text-lg font-medium">Site publicado</p>
                    <p className="mt-1 text-sm text-foreground/60">Precisa de algum ajuste? Peça pelas mensagens.</p>
                  </div>
                  {liveUrl && <a href={liveUrl} target="_blank" rel="noopener noreferrer" className="flex h-9 items-center gap-1.5 rounded-lg bg-foreground px-4 text-[13px] font-medium text-background">Abrir site <ArrowUpRight className="h-3.5 w-3.5" /></a>}
                </div>
              )}
            </section>}

            {taskProgress.hasTasks && tasksAvailable && (
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
                <section>
                  <h2 className="text-[13px] text-foreground/60">Em andamento agora</h2>
                  {getTasksByStatus('doing').length > 0 ? (
                    <ul className="mt-2 divide-y divide-surface-border border-y border-surface-border">
                      {getTasksByStatus('doing').slice(0, 5).map(task => (
                        <li key={task.id} className="flex items-center gap-3 py-2.5 text-sm">
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" />
                          <span className="min-w-0 truncate">{task.title}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-foreground/55">Nada em execução neste momento.</p>}
                </section>
                <section>
                  <h2 className="text-[13px] text-foreground/60">Concluído recentemente</h2>
                  {getTasksByStatus('done').length > 0 ? (
                    <ul className="mt-2 divide-y divide-surface-border border-y border-surface-border">
                      {getTasksByStatus('done').slice(-5).reverse().map(task => (
                        <li key={task.id} className="flex items-center gap-3 py-2.5 text-sm text-foreground/60">
                          <Check className="h-3.5 w-3.5 shrink-0 text-emerald-500" aria-hidden="true" />
                          <span className="min-w-0 truncate">{task.title}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="mt-2 text-sm text-foreground/55">Nenhuma tarefa concluída ainda.</p>}
                </section>
              </div>
            )}

            {currentStep && !cancelled && (
              <section>
                <h2 className="text-[13px] text-foreground/60">Próxima entrega</h2>
                <button onClick={() => setActiveTab("timeline")} className="group mt-2 flex w-full items-start justify-between gap-4 rounded-xl border border-surface-border p-4 text-left transition-colors hover:border-foreground/25">
                  <div className="min-w-0">
                    <p className="text-[15px] font-medium">{currentStep.title}</p>
                    {currentStep.description && <p className="mt-1 line-clamp-2 text-[13px] text-foreground/65">{currentStep.description}</p>}
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-xs text-foreground/55">{currentStep.date || "Sem data"} <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" /></span>
                </button>
              </section>
            )}

            {!cancelled && <section>
              <h2 className="text-[13px] text-foreground/60">Como o projeto avança</h2>
              <ol className="mt-3">
                {PROCESS_STAGES.map((stage, i) => {
                  const done = i < processIndex;
                  const current = i === processIndex;
                  const last = i === PROCESS_STAGES.length - 1;
                  return (
                    <motion.li key={stage.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.05 }} className="relative flex gap-4 pb-6 last:pb-0">
                      {!last && <span className={`absolute left-[11px] top-7 bottom-1 w-px ${done ? "bg-emerald-500/40" : "bg-surface-border"}`} aria-hidden="true" />}
                      <span className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] tabular-nums ${done ? "bg-emerald-500/15 text-emerald-500" : current ? "bg-accent text-white" : "bg-foreground/[0.06] text-foreground/55"}`}>
                        {done ? <Check className="h-3 w-3" /> : i + 1}
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <p className={`text-sm font-medium ${!done && !current ? "text-foreground/65" : ""}`}>
                          {stage.label}
                          {current && <span className="ml-2 text-xs font-normal text-accent">agora</span>}
                        </p>
                        <p className="mt-0.5 text-[13px] text-foreground/60">{stage.what}</p>
                      </div>
                    </motion.li>
                  );
                })}
              </ol>
            </section>}
          </div>
        )}

        {activeTab === "timeline" && canManage && (
          <div className="space-y-6">
            {selectedProject?.timeline_requested && steps.length === 0 && (
              <p className="rounded-lg border border-accent/30 bg-accent/[0.05] px-4 py-3 text-[13px] text-foreground/80">O cliente pediu um cronograma. Adicione as datas previstas de cada etapa abaixo.</p>
            )}
            {steps.length > 0 && (
              <ul className="divide-y divide-surface-border overflow-hidden rounded-xl border border-surface-border">
                {steps.map(step => (
                  <li key={step.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium">{step.title}</p>
                      <p className="mt-0.5 text-[13px] text-foreground/60">{step.date || "Sem data"}{step.description ? ` · ${step.description}` : ""}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <SelectMenu
                        ariaLabel={`Status de ${step.title}`}
                        className="min-w-40"
                        triggerClassName="h-8 rounded-lg px-2.5 text-[13px]"
                        value={step.status}
                        disabled={saving === step.id}
                        onChange={v => void manage(step.id, { action: "step.update", id: step.id, data: { status: v } })}
                        options={[{ value: "upcoming", label: "Próxima" }, { value: "current", label: "Em andamento" }, { value: "completed", label: "Concluída" }]}
                      />
                      <button type="button" disabled={saving === step.id} onClick={() => void manage(step.id, { action: "step.delete", id: step.id })} aria-label={`Remover ${step.title}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-foreground/45 transition-colors hover:bg-red-500/10 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <form
              onSubmit={async e => {
                e.preventDefault();
                if (!newStep.title.trim()) return;
                const ok = await manage("step-new", { action: "step.create", data: { ...newStep, status: steps.length === 0 ? "current" : "upcoming", order_index: steps.length } });
                if (ok) setNewStep({ title: "", date: "", description: "" });
              }}
              className="rounded-xl border border-dashed border-surface-border p-4"
            >
              <p className="text-sm font-medium">Adicionar etapa ao cronograma</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_180px]">
                <input value={newStep.title} onChange={e => setNewStep(s => ({ ...s, title: e.target.value }))} placeholder="Ex.: Entrega do layout" maxLength={160} className="h-9 rounded-lg border border-surface-border bg-surface px-3 text-[13px] placeholder:text-foreground/40 focus:border-accent/50 focus:outline-none" />
                <input value={newStep.date} onChange={e => setNewStep(s => ({ ...s, date: e.target.value }))} placeholder="Data prevista, ex.: 15 de dez" maxLength={60} className="h-9 rounded-lg border border-surface-border bg-surface px-3 text-[13px] placeholder:text-foreground/40 focus:border-accent/50 focus:outline-none" />
              </div>
              <input value={newStep.description} onChange={e => setNewStep(s => ({ ...s, description: e.target.value }))} placeholder="Detalhe opcional" maxLength={300} className="mt-2 h-9 w-full rounded-lg border border-surface-border bg-surface px-3 text-[13px] placeholder:text-foreground/40 focus:border-accent/50 focus:outline-none" />
              <button type="submit" disabled={!newStep.title.trim() || saving === "step-new"} className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50">
                {saving === "step-new" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Adicionar etapa
              </button>
            </form>
          </div>
        )}

        {activeTab === "timeline" && !canManage && (
          steps.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-surface-border px-6 py-14 text-center">
              {cancelled ? (
                <h3 className="text-sm font-semibold">Projeto cancelado, sem cronograma</h3>
              ) : selectedProject?.timeline_requested ? (
                <>
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/10 text-emerald-500"><Check className="h-4 w-4" /></span>
                  <h3 className="mt-3 text-sm font-semibold">Cronograma solicitado</h3>
                  <p className="mt-1 max-w-sm text-[13px] text-foreground/60">{requestedSuccess ? "Pedido enviado. " : ""}A equipe está organizando as datas de entrega deste projeto.</p>
                </>
              ) : (
                <>
                  <h3 className="text-sm font-semibold">Ainda não há cronograma</h3>
                  <p className="mt-1 max-w-sm text-[13px] text-foreground/60">Peça à equipe as datas previstas de cada etapa.</p>
                  <button onClick={handleRequestTimeline} disabled={requesting} className="mt-5 inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50">
                    {requesting ? "Enviando…" : "Solicitar cronograma"}
                  </button>
                </>
              )}
            </div>
          ) : (
            <ol className="relative">
              {steps.map((step, index) => {
                const isCompleted = step.status === 'completed';
                const isCurrent = step.status === 'current';
                const last = index === steps.length - 1;
                return (
                  <motion.li key={step.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 8) * 0.04 }} className="relative flex gap-4 pb-8">
                    {!last && <span className={`absolute left-[5px] top-4 bottom-0 w-px ${isCompleted ? "bg-emerald-500/40" : "bg-surface-border"}`} aria-hidden="true" />}
                    <span className={`relative z-10 mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full border-2 ${isCompleted ? "border-emerald-500 bg-emerald-500" : isCurrent ? "border-accent bg-background" : "border-foreground/20 bg-background"}`} aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h3 className={`text-[15px] font-medium ${step.status === 'upcoming' ? "text-foreground/65" : ""}`}>{step.title}</h3>
                        <span className="text-xs text-foreground/55">
                          {isCurrent && <span className="mr-2 text-accent">Em andamento</span>}
                          {isCompleted && <span className="mr-2 text-emerald-500">Concluído</span>}
                          {step.date || "Sem data"}
                        </span>
                      </div>
                      {step.description && <p className="mt-1 text-[13px] leading-relaxed text-foreground/70">{step.description}</p>}
                      {step.photo_url && (
                        <div className="mt-3 aspect-video max-w-md overflow-hidden rounded-xl border border-surface-border">
                          <ProgressiveImage src={step.photo_url} alt={`Prévia de ${step.title}`} className="h-full w-full object-cover" />
                        </div>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </ol>
          )
        )}

        {activeTab === "tasks" && canManage && (
          <form
            onSubmit={async e => {
              e.preventDefault();
              if (!newTask.trim()) return;
              const ok = await manage("task-new", { action: "task.create", data: { title: newTask } });
              if (ok) setNewTask("");
            }}
            className="mb-6 flex gap-2"
          >
            <input value={newTask} onChange={e => setNewTask(e.target.value)} placeholder="Nova tarefa, ex.: Montar página de contato" maxLength={200} aria-label="Nova tarefa" className="h-9 min-w-0 flex-1 rounded-lg border border-surface-border bg-surface px-3 text-[13px] placeholder:text-foreground/40 focus:border-accent/50 focus:outline-none" />
            <button type="submit" disabled={!newTask.trim() || saving === "task-new"} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-accent px-4 text-[13px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {saving === "task-new" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} Adicionar
            </button>
          </form>
        )}

        {activeTab === "tasks" && (
          !tasksAvailable ? (
            <p className="py-12 text-center text-sm text-foreground/55">Tarefas indisponíveis no momento.</p>
          ) : tasks.length === 0 ? (
            <p className="py-12 text-center text-sm text-foreground/55">{canManage ? "Adicione as tarefas do projeto. O progresso do cliente é calculado a partir delas." : "Nenhuma tarefa cadastrada ainda."}</p>
          ) : (
            <div className="grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-6">
              {([
                { key: 'todo', label: "A fazer", dot: "bg-foreground/30" },
                { key: 'doing', label: "Em andamento", dot: "bg-accent" },
                { key: 'done', label: "Concluídas", dot: "bg-emerald-500" },
              ] as const).map(col => {
                const items = getTasksByStatus(col.key);
                return (
                  <section key={col.key}>
                    <h3 className="flex items-center gap-2 text-[13px] text-foreground/60">
                      <span className={`h-1.5 w-1.5 rounded-full ${col.dot}`} aria-hidden="true" />
                      {col.label}
                      <span className="tabular-nums text-foreground/45">{items.length}</span>
                    </h3>
                    <ul className="mt-3 space-y-2">
                      {items.map(task => (
                        <li key={task.id} className={`group rounded-lg border border-surface-border px-3 py-2.5 text-[13px] ${col.key === 'done' ? "text-foreground/60" : ""}`}>
                          <span className="block">{task.title}</span>
                          {canManage && (
                            <div className="mt-2 flex items-center gap-1">
                              {([['todo', 'A fazer'], ['doing', 'Fazendo'], ['done', 'Feita']] as const).filter(([k]) => k !== col.key).map(([k, label]) => (
                                <button key={k} type="button" disabled={saving === task.id} onClick={() => void manage(task.id, { action: "task.update", id: task.id, data: { status: k } })} className="h-7 rounded-md px-2 text-xs text-foreground/65 ring-1 ring-surface-border transition-colors hover:text-foreground disabled:opacity-50">{k === 'done' ? <><Check className="mr-1 inline h-3 w-3" />{label}</> : label}</button>
                              ))}
                              <button type="button" disabled={saving === task.id} onClick={() => void manage(task.id, { action: "task.delete", id: task.id })} aria-label={`Remover ${task.title}`} className="ml-auto flex h-7 w-7 items-center justify-center rounded-md text-foreground/40 opacity-0 transition-opacity hover:bg-red-500/10 hover:text-red-500 focus-visible:opacity-100 group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5" /></button>
                            </div>
                          )}
                        </li>
                      ))}
                      {items.length === 0 && <li className="px-1 text-[13px] text-foreground/45">Nada aqui.</li>}
                    </ul>
                  </section>
                );
              })}
            </div>
          )
        )}

        </motion.div>
        </AnimatePresence>
          </div>
          <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
            <div className="overflow-hidden rounded-xl border border-surface-border">
              <div className="aspect-[16/10] bg-foreground/[0.03]">
                {selectedProject?.cover_url ? (
                  <ProgressiveImage src={selectedProject.cover_url} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-3xl font-semibold uppercase text-foreground/10">{(selectedProject?.name || "").substring(0, 2)}</div>
                )}
              </div>
              <dl className="divide-y divide-surface-border text-[13px]">
                {formatDate(selectedProject?.created_at, true) && <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-foreground/60">Comprado em</dt><dd>{formatDate(selectedProject?.created_at, true)}</dd></div>}
                {formatBRL(selectedProject?.price) && <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-foreground/60">Valor</dt><dd className="tabular-nums">{formatBRL(selectedProject?.price)}</dd></div>}
                {selectedProject?.category && <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-foreground/60">Categoria</dt><dd className="truncate">{selectedProject.category}</dd></div>}
                <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-foreground/60">Status</dt><dd>{statusLine}</dd></div>
                {selectedProject?.preview_url && <div className="flex justify-between gap-3 px-4 py-2.5"><dt className="text-foreground/60">Prévia</dt><dd><a href={selectedProject.preview_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">Abrir <ArrowUpRight className="h-3 w-3" /></a></dd></div>}
              </dl>
              {Array.isArray(selectedProject?.technologies) && selectedProject.technologies.length > 0 && (
                <div className="flex flex-wrap gap-1.5 border-t border-surface-border px-4 py-3">
                  {selectedProject.technologies.slice(0, 8).map((tech: string) => <span key={tech} className="rounded-md bg-foreground/[0.06] px-2 py-0.5 text-xs text-foreground/60">{tech}</span>)}
                </div>
              )}
            </div>
            <SupportCard />
          </aside>
        </div>
      </div>
    </div>
    </MotionConfig>
  );
}

export default function IntegratedTimelinePage() {
  return (
    <Suspense fallback={<PageSkeleton variant="timeline" />}>
      <IntegratedTimelineContent />
    </Suspense>
  );
}
