"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useEffect, useState, use, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { PageSkeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  LayoutGrid,
  ListTodo,
  Activity,
  Image as ImageIcon,
  Check,
  ExternalLink,
  MessageSquareText,
  ShieldCheck,
  Zap,
  ChevronRight,
  ShoppingBag
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { calculateTaskProgress, loadProjectWorkItems, WORK_ITEMS_RLS_ENABLED, WORK_ITEMS_READ_ENABLED } from "@/lib/work-items/progress.mjs";

type Task = { id: string; title: string; status: 'todo' | 'doing' | 'review' | 'done'; created_at: string; };

export default function EnhancedProjectProgressPage({ params }: { params: Promise<{ id: string }> }) {
  const router = useRouter();
  const resolvedParams = use(params);
  const projectId = resolvedParams.id;

  const [project, setProject] = useState<any>(null);
  const [authorizedProjectId, setAuthorizedProjectId] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [projectLoadError, setProjectLoadError] = useState<string | null>(null);
  const [steps, setSteps] = useState<any[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [workItemsError, setWorkItemsError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "timeline" | "tasks">("overview");
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    if (!projectId) return;
    setLoading(true);
    setAccessDenied(false);
    setProjectLoadError(null);
    setWorkItemsError(null);
    setAuthorizedProjectId(null);

    const { data: authData, error: authError } = await supabase.auth.getUser();
    if (authError) {
      setProjectLoadError("Não foi possível validar sua sessão. Tente novamente.");
      setLoading(false);
      return;
    }
    if (!authData.user) {
      setAccessDenied(true);
      setLoading(false);
      return;
    }

    // A public project may be visible in the gallery. Work items are only
    // requested for an authenticated client/developer assigned to the project.
    const { data: proj, error: projectError } = await supabase.from('projects').select('*').eq('id', projectId).maybeSingle();
    if (projectError) {
      setProjectLoadError("Não foi possível verificar o acesso ao projeto. Tente novamente.");
      setLoading(false);
      return;
    }
    if (!proj || (proj.client_id !== authData.user.id && proj.developer_id !== authData.user.id)) {
      setProject(null);
      setAuthorizedProjectId(null);
      setSteps([]);
      setTasks([]);
      setAccessDenied(true);
      setLoading(false);
      return;
    }
    setProject(proj);
    setAuthorizedProjectId(proj.id);

    if (!WORK_ITEMS_READ_ENABLED) {
      setSteps([]);
      setTasks([]);
      setLoading(false);
      return;
    }

    try {
      const data = await loadProjectWorkItems(supabase, [projectId]);
      setSteps(data.timeline_steps);
      setTasks(data.tasks);
    } catch {
      setWorkItemsError("Não foi possível carregar tarefas e etapas deste projeto.");
      setSteps([]); setTasks([]);
    }

    setLoading(false);
  };

  useEffect(() => {
    fetchData();
  }, [projectId]);

  useEffect(() => {
    if (!authorizedProjectId) return;
    if (!WORK_ITEMS_RLS_ENABLED) return;
    const channel = supabase.channel(`progress-${authorizedProjectId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tasks', filter: `project_id=eq.${authorizedProjectId}` }, () => {
        fetchData();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tasks', filter: `project_id=eq.${authorizedProjectId}` }, () => {
        fetchData();
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'timeline_steps', filter: `project_id=eq.${authorizedProjectId}` }, () => {
        fetchData();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'timeline_steps', filter: `project_id=eq.${authorizedProjectId}` }, () => {
        fetchData();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [authorizedProjectId]);

  useEffect(() => {
    if (!authorizedProjectId || !WORK_ITEMS_READ_ENABLED) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      loadProjectWorkItems(supabase, [authorizedProjectId]).then((data) => {
        setWorkItemsError(null);
        setSteps(data.timeline_steps);
        setTasks(data.tasks);
      }).catch(() => setWorkItemsError("Não foi possível atualizar as tarefas ou etapas do projeto."));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [authorizedProjectId, projectId]);

  const getTasksByStatus = (status: Task['status']) => tasks.filter(t => t.status === status);
  const taskProgress = calculateTaskProgress(tasks);
  const completedSteps = steps.filter(s => s.status === 'completed').length;
  const currentStep = steps.find(s => s.status === 'current') || steps.find(s => s.status === 'upcoming');
  const computedPct = taskProgress.progressPercent;

  if (loading) return <PageSkeleton variant="board" />;

  if (accessDenied) {
    return (
      <div className="flex min-h-[70vh] flex-1 items-center justify-center bg-background p-6 text-foreground">
        <div className="max-w-md rounded-3xl border border-surface-border bg-surface p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold">Projeto não disponível</h1>
          <p className="mt-2 text-sm text-foreground/60">Este projeto não existe ou sua conta não tem autorização para acessá-lo.</p>
          <button onClick={() => router.push("/projects")} className="mt-6 rounded-xl bg-accent px-5 py-3 text-sm font-bold text-white">Voltar aos projetos</button>
        </div>
      </div>
    );
  }

  if (projectLoadError) {
    return <div role="alert" className="flex min-h-[70vh] flex-1 flex-col items-center justify-center gap-3 bg-background p-6 text-sm text-red-500">{projectLoadError}<button onClick={fetchData} className="underline">Tentar novamente</button></div>;
  }

  return (
    <div className="flex-1 flex flex-col p-6 sm:p-10 overflow-y-auto bg-background text-foreground custom-scrollbar transition-colors duration-300">
      <div className="max-w-6xl mx-auto w-full space-y-8 pb-20">

        {/* Header com Botão Voltar para Minhas Compras */}
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="bg-surface border border-surface-border rounded-3xl p-6 md:p-8 shadow-sm relative overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <button
                onClick={() => router.push("/projects")}
                className="p-3.5 bg-background border border-surface-border rounded-2xl hover:border-accent/40 text-foreground transition-all cursor-pointer group"
                title="Voltar para Minhas Compras"
              >
                <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
              </button>
              <div>
                <span className="text-[10px] font-black text-accent uppercase tracking-[0.25em] mb-1 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" /> Progresso da Operação
                </span>
                <h1 className="text-2xl md:text-4xl font-black text-foreground tracking-tight">{project?.name || "Projeto"}</h1>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => router.push('/chat')}
                className="px-5 py-2.5 bg-accent hover:bg-accent/90 text-white rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-2 shadow-lg shadow-accent/20 cursor-pointer"
              >
                <MessageSquareText className="w-4 h-4" /> Chat com Equipe
              </button>
              <button
                onClick={() => router.push('/projects')}
                className="px-4 py-2.5 bg-background border border-surface-border text-foreground rounded-xl font-bold text-xs uppercase tracking-wider transition-all flex items-center gap-1.5 cursor-pointer hover:border-foreground/20"
              >
                <ShoppingBag className="w-4 h-4 text-accent" /> Minhas Compras
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-8 mt-6 pt-6 border-t border-surface-border">
            <div>
              <span className="text-[10px] font-black text-foreground/55 mb-1 block uppercase tracking-widest">Status da Produção</span>
              <div className="flex items-center gap-2">
                <div className="w-2.5 h-2.5 rounded-full bg-accent animate-pulse" />
                <span className="text-sm font-bold text-foreground">Desenvolvimento Ativo</span>
              </div>
            </div>
            <div>
              <span className="text-[10px] font-black text-foreground/55 mb-1 block uppercase tracking-widest">Progresso Total</span>
              <div className="flex items-center gap-3">
                <div className="w-32 h-2.5 bg-background border border-surface-border rounded-full overflow-hidden">
                  <div className="h-full bg-accent" style={{ width: `${WORK_ITEMS_READ_ENABLED && !workItemsError ? computedPct : 0}%` }} />
                </div>
                <span className="text-sm font-black text-accent">{!WORK_ITEMS_READ_ENABLED || workItemsError ? "—" : taskProgress.hasTasks ? `${computedPct}%` : "Sem tarefas · 0%"}</span>
              </div>
            </div>
            {project?.deploy_url && (
              <div>
                <span className="text-[10px] font-black text-foreground/55 mb-1 block uppercase tracking-widest">Link de Demonstração</span>
                <a
                  href={project.deploy_url.startsWith('http') ? project.deploy_url : `https://${project.deploy_url}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-bold text-accent hover:underline flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Acessar Online
                </a>
              </div>
            )}
          </div>

          {workItemsError && <p role="alert" className="mt-5 rounded-xl border border-red-500/30 bg-red-500/5 p-3 text-sm text-red-500">{workItemsError} <button onClick={fetchData} className="ml-2 underline">Tentar novamente</button></p>}
          {!WORK_ITEMS_READ_ENABLED && <p role="status" className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-600">Tarefas e progresso indisponíveis até que o acesso protegido às tarefas e etapas seja validado.</p>}
        </motion.div>

        {/* Abas */}
        <div className="flex items-center gap-2 border-b border-surface-border pb-1">
          <button
            onClick={() => setActiveTab("overview")}
            className={`px-5 py-3 rounded-2xl text-xs md:text-sm font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === "overview"
                ? "bg-accent text-white shadow-lg shadow-accent/20"
                : "bg-surface text-foreground/60 hover:text-foreground border border-surface-border"
            }`}
          >
            <LayoutGrid className="w-4 h-4" /> Visão Geral
          </button>

          <button
            onClick={() => setActiveTab("timeline")}
            className={`px-5 py-3 rounded-2xl text-xs md:text-sm font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === "timeline"
                ? "bg-accent text-white shadow-lg shadow-accent/20"
                : "bg-surface text-foreground/60 hover:text-foreground border border-surface-border"
            }`}
          >
            <Calendar className="w-4 h-4" /> Cronograma ({steps.length})
          </button>

          <button
            onClick={() => setActiveTab("tasks")}
            className={`px-5 py-3 rounded-2xl text-xs md:text-sm font-black uppercase tracking-wider transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === "tasks"
                ? "bg-accent text-white shadow-lg shadow-accent/20"
                : "bg-surface text-foreground/60 hover:text-foreground border border-surface-border"
            }`}
          >
            <ListTodo className="w-4 h-4" /> Quadro de Tarefas ({WORK_ITEMS_READ_ENABLED && !workItemsError ? tasks.length : "—"})
          </button>
        </div>

        {/* CONTEÚDO TAB: VISÃO GERAL */}
        {activeTab === "overview" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

              {/* Card Resumo do Cronograma */}
              <div className="bg-surface border border-surface-border rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-accent mb-2 block">
                    Etapas do Cronograma
                  </span>
                  <h3 className="text-xl font-bold text-foreground mb-2">
                    {currentStep ? currentStep.title : "Cronograma em estruturação"}
                  </h3>
                  <p className="text-xs text-foreground/60 leading-relaxed mb-4">
                    {currentStep ? currentStep.description : "Os marcos de desenvolvimento serão liberados em breve pelo operador."}
                  </p>
                </div>
                <div className="pt-4 border-t border-surface-border flex items-center justify-between">
                  <span className="text-xs text-foreground/55 font-bold">{completedSteps} de {steps.length} etapas concluídas</span>
                  <button onClick={() => setActiveTab("timeline")} className="text-xs font-black text-accent uppercase tracking-wider hover:underline flex items-center gap-1">
                    Ver Cronograma <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Card Resumo das Tarefas */}
              <div className="bg-surface border border-surface-border rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-foreground/55 mb-2 block">
                    Quadro de Tarefas do Projeto
                  </span>
                  <h3 className="text-xl font-bold text-foreground mb-2">
                    {WORK_ITEMS_READ_ENABLED && !workItemsError ? `${tasks.length} Tarefas Registradas` : "Tarefas indisponíveis"}
                  </h3>
                  <p className="text-xs text-foreground/60 leading-relaxed mb-4">
                    Acompanhe em tempo real as demandas de produção e testes em execução.
                  </p>
                </div>
                <div className="pt-4 border-t border-surface-border flex items-center justify-between">
                  <span className="text-xs text-emerald-500 font-bold">{getTasksByStatus('done').length} concluídas</span>
                  <button onClick={() => setActiveTab("tasks")} className="text-xs font-black text-accent uppercase tracking-wider hover:underline flex items-center gap-1">
                    Ver Quadro <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

            </div>
          </motion.div>
        )}

        {/* CONTEÚDO TAB: CRONOGRAMA */}
        {activeTab === "timeline" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            {steps.length === 0 ? (
              <div className="bg-surface border border-surface-border rounded-3xl p-12 text-center text-foreground/55 font-bold">
                Nenhuma etapa cadastrada no cronograma deste site por enquanto.
              </div>
            ) : (
              <div className="relative">
                <div className="absolute left-[27px] top-4 bottom-4 w-px bg-surface-border hidden md:block" />
                <div className="flex flex-col gap-6">
                  {steps.map((step, idx) => (
                    <div key={step.id} className="flex items-start gap-5 relative group">
                      <div className={`z-10 w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 border relative bg-background ${
                        step.status === 'completed' ? 'border-emerald-500/30 text-emerald-500 bg-emerald-500/10' :
                        step.status === 'current' ? 'border-accent/30 text-accent bg-accent/10' :
                        'border-surface-border text-foreground/45 bg-surface'
                      }`}>
                        {step.status === 'completed' ? <CheckCircle2 className="w-6 h-6" /> :
                         step.status === 'current' ? <Clock className="w-6 h-6 animate-spin" /> :
                         <Circle className="w-5 h-5 stroke-[1.5]" />}
                      </div>

                      <div className={`flex-1 bg-surface py-6 px-6 md:px-8 rounded-3xl border transition-all ${
                        step.status === 'current' ? 'border-accent shadow-lg shadow-accent/5' : 'border-surface-border hover:border-foreground/10'
                      }`}>
                        <div className="flex justify-between items-start md:items-center flex-col md:flex-row gap-2 mb-2">
                          <h3 className={`font-black text-lg ${step.status === 'upcoming' ? 'text-foreground/65' : 'text-foreground'}`}>{step.title}</h3>
                          <span className="text-xs font-bold text-foreground/55 bg-background border border-surface-border px-3 py-1 rounded-lg">{step.date}</span>
                        </div>
                        <p className="text-sm text-foreground/60 leading-relaxed font-medium">{step.description}</p>
                        {step.photo_url && (
                          <div className="mt-4 rounded-2xl overflow-hidden border border-surface-border bg-background max-w-lg aspect-video">
                            <ProgressiveImage src={step.photo_url} alt={`Imagem da etapa ${step.title}`} className="w-full h-full object-cover" />
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* CONTEÚDO TAB: QUADRO DE TAREFAS */}
        {activeTab === "tasks" && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {/* Pendências */}
              <div className="bg-surface border border-surface-border rounded-3xl p-6 shadow-sm flex flex-col min-h-[400px]">
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-border">
                  <h3 className="font-black text-xs uppercase tracking-widest text-foreground/60 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-foreground/30" /> A Fazer
                  </h3>
                  <span className="text-xs font-black bg-background border border-surface-border px-2.5 py-1 rounded-full">{getTasksByStatus('todo').length}</span>
                </div>
                <div className="flex flex-col gap-3 flex-1">
                  {getTasksByStatus('todo').map(task => (
                    <div key={task.id} className="p-4 bg-background border border-surface-border rounded-2xl shadow-sm">
                      <p className="text-sm font-bold text-foreground">{task.title}</p>
                    </div>
                  ))}
                  {getTasksByStatus('todo').length === 0 && <div className="flex-1 flex items-center justify-center text-xs text-foreground/45 font-bold">Sem pendências</div>}
                </div>
              </div>

              {/* Produção */}
              <div className="bg-surface border border-accent/20 rounded-3xl p-6 shadow-sm flex flex-col min-h-[400px]">
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-border">
                  <h3 className="font-black text-xs uppercase tracking-widest text-accent flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-accent animate-ping" /> Em Produção
                  </h3>
                  <span className="text-xs font-black bg-accent/10 border border-accent/20 text-accent px-2.5 py-1 rounded-full">{getTasksByStatus('doing').length}</span>
                </div>
                <div className="flex flex-col gap-3 flex-1">
                  {getTasksByStatus('doing').map(task => (
                    <div key={task.id} className="p-4 bg-background border-l-4 border-l-accent border-surface-border rounded-2xl shadow-sm">
                      <p className="text-sm font-black text-foreground">{task.title}</p>
                    </div>
                  ))}
                  {getTasksByStatus('doing').length === 0 && <div className="flex-1 flex items-center justify-center text-xs text-foreground/45 font-bold">Aguardando início</div>}
                </div>
              </div>

              {/* Concluído */}
              <div className="bg-surface border border-surface-border rounded-3xl p-6 shadow-sm flex flex-col min-h-[400px]">
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-surface-border">
                  <h3 className="font-black text-xs uppercase tracking-widest text-emerald-500 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Concluído
                  </h3>
                  <span className="text-xs font-black bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 px-2.5 py-1 rounded-full">{getTasksByStatus('done').length}</span>
                </div>
                <div className="flex flex-col gap-3 flex-1">
                  {getTasksByStatus('done').map(task => (
                    <div key={task.id} className="p-4 bg-background border border-surface-border rounded-2xl shadow-sm">
                      <p className="text-sm font-bold text-foreground line-through opacity-80">{task.title}</p>
                    </div>
                  ))}
                  {getTasksByStatus('done').length === 0 && <div className="flex-1 flex items-center justify-center text-xs text-foreground/45 font-bold">Nenhuma concluída</div>}
                </div>
              </div>
            </div>
          </motion.div>
        )}

      </div>
    </div>
  );
}
