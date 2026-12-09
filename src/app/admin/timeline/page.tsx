/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, react-hooks/immutability */
"use client";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useState, useEffect, useRef, Suspense } from "react";
import { StatusSelect } from "@/components/ui/status-select";
import { calculateTaskProgress } from "@/lib/work-items/progress.mjs";
import { Calendar, Plus, Trash2, CheckCircle2, Clock, Circle, ChevronUp, ChevronDown, Rocket, AlertCircle, ImageIcon, Bell, Save, Users, Search, Check } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useSearchParams } from "next/navigation";

function AdminTimelineContent() {
    const searchParams = useSearchParams();
    const [projects, setProjects] = useState<any[]>([]);
    const [selectedProjectId, setSelectedProjectId] = useState<string>("");
    const [steps, setSteps] = useState<any[]>([]);
    const [tasks, setTasks] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState<string | null>(null);
    const [dataError, setDataError] = useState<string | null>(null);

    const loadProjects = async () => {
        try {
            const res = await fetch('/api/admin/projects');
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Não foi possível carregar projetos.");
            const data = json.projects || [];
            setProjects(data);
            if (data.length > 0) {
                const paramProject = searchParams.get('project');
                if (paramProject && data.find((p: any) => p.id === paramProject)) {
                    setSelectedProjectId(paramProject);
                } else if (!selectedProjectId) {
                    setSelectedProjectId((data.find((p: any) => isWaiting(p)) ?? data[0]).id);
                }
            }
        } catch (err) {
            setDataError(err instanceof Error ? err.message : "Não foi possível carregar projetos.");
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadProjects();
    }, []);

    useEffect(() => {
        if (selectedProjectId) {
            loadSteps(selectedProjectId);
        }
    }, [selectedProjectId]);

    const loadSteps = async (pid: string) => {
        setDataError(null);
        try {
            const [stepsResponse, tasksResponse] = await Promise.all([
                fetch(`/api/admin/work-items?kind=timeline_steps&projectId=${encodeURIComponent(pid)}`),
                fetch(`/api/admin/work-items?kind=tasks&projectId=${encodeURIComponent(pid)}`),
            ]);
            const [stepsResult, tasksResult] = await Promise.all([stepsResponse.json(), tasksResponse.json()]);
            if (!stepsResponse.ok || !tasksResponse.ok) throw new Error(stepsResult.error || tasksResult.error || "Não foi possível carregar os itens do projeto.");
            setSteps(stepsResult.items || []);
            setTasks(tasksResult.items || []);
        } catch (err) {
            setSteps([]);
            setTasks([]);
            setDataError(err instanceof Error ? err.message : "Não foi possível carregar os itens do projeto.");
        }
    };

    const handleAddStep = async () => {
        const newStep = {
            project_id: selectedProjectId,
            title: `Etapa ${steps.length + 1}`,
            description: "",
            date: "A definir",
            status: "upcoming",
            photo_url: "",
            order_index: steps.length + 1
        };
        try {
            const response = await fetch('/api/admin/work-items', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'timeline_steps', ...newStep }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Não foi possível criar a etapa.");
            setSteps([...steps, result.item]);
            setProjects((ps) => ps.map((p) => p.id === selectedProjectId ? { ...p, timeline_steps_count: (p.timeline_steps_count ?? 0) + 1 } : p));
            setDataError(null);
        } catch (err) {
            setDataError(err instanceof Error ? err.message : "Não foi possível criar a etapa.");
        }
    };

    const handleUpdateStep = async (id: string, updates: any) => {
        setSaving(id);
        try {
            const response = await fetch('/api/admin/work-items', {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kind: 'timeline_steps', id, changes: updates }),
            });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Não foi possível atualizar a etapa.");
            setSteps(steps.map(s => s.id === id ? { ...s, ...result.item } : s));
            setDataError(null);
        } catch (err) {
            setDataError(err instanceof Error ? err.message : "Não foi possível atualizar a etapa.");
        }
        setTimeout(() => setSaving(null), 800);
    };

    const handleDeleteStep = async (id: string) => {
        if (!confirm("Deletar esta etapa?")) return;
        try {
            const response = await fetch(`/api/admin/work-items?kind=timeline_steps&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
            const result = await response.json();
            if (!response.ok) throw new Error(result.error || "Não foi possível remover a etapa.");
            setSteps(steps.filter(s => s.id !== id));
        } catch (err) {
            setDataError(err instanceof Error ? err.message : "Não foi possível remover a etapa.");
        }
    };

    const handleMoveStep = async (index: number, direction: 'up' | 'down') => {
        const newSteps = steps.map((step) => ({ ...step }));
        const targetIndex = direction === 'up' ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= newSteps.length) return;

        // Troca os steps
        [newSteps[index], newSteps[targetIndex]] = [newSteps[targetIndex], newSteps[index]];

        // Atualiza order_index
        newSteps.forEach((s, i) => { s.order_index = i + 1; });
        try {
            for (const step of newSteps) {
                const response = await fetch('/api/admin/work-items', {
                    method: 'PATCH', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ kind: 'timeline_steps', id: step.id, changes: { order_index: step.order_index } }),
                });
                if (!response.ok) throw new Error("Não foi possível salvar a ordem das etapas.");
            }
            setSteps(newSteps);
            setDataError(null);
        } catch (err) {
            setDataError(err instanceof Error ? err.message : "Não foi possível salvar a ordem das etapas.");
            await loadSteps(selectedProjectId);
        }
    };

    if (loading) return <PageSkeleton variant="timeline" />;

    const currentProject = projects.find(p => p.id === selectedProjectId);
    const waiting = projects.filter(isWaiting);
    const taskProgress = calculateTaskProgress(tasks);
    const completedSteps = steps.filter(s => s.status === 'completed').length;
    const progressPct = taskProgress.progressPercent;

    return (
        <div className="flex-1 overflow-y-auto p-6 md:p-10 bg-background custom-scrollbar">
            <div className="max-w-5xl mx-auto">

                {/* Header */}
                <div className="mb-6 flex flex-col justify-between gap-5 md:flex-row md:items-end">
                    <div>
                        <h1 className="text-3xl font-semibold tracking-[-0.03em] text-foreground">Cronograma</h1>
                        <p className="mt-1 text-sm text-foreground/60">Monte as etapas que o cliente acompanha na área dele. Quem pediu cronograma aparece primeiro.</p>
                    </div>
                    <ProjectPicker projects={projects} value={selectedProjectId} onChange={setSelectedProjectId} />
                </div>

                {/* Fila: clientes aguardando cronograma */}
                {waiting.length > 0 && (
                    <section className="mb-6 rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4">
                        <div className="mb-3 flex items-center gap-2 text-sm">
                            <Bell className="h-4 w-4 text-amber-500" />
                            <span className="font-medium text-foreground">{waiting.length === 1 ? "1 cliente aguardando cronograma" : `${waiting.length} clientes aguardando cronograma`}</span>
                            <span className="text-foreground/55">· o cliente clicou em &ldquo;Pedir cronograma&rdquo; e ainda não tem nenhuma etapa</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {waiting.map((p) => (
                                <button key={p.id} type="button" onClick={() => setSelectedProjectId(p.id)}
                                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors ${p.id === selectedProjectId ? "border-amber-500/60 bg-amber-500/10" : "border-surface-border bg-surface hover:border-amber-500/40"}`}>
                                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-foreground/[0.07] text-xs font-medium">{(p.profiles?.name || p.profiles?.email || "?").charAt(0).toUpperCase()}</span>
                                    <span><span className="block font-medium text-foreground">{p.profiles?.name || p.profiles?.email || "Cliente"}</span><span className="block text-xs text-foreground/55">{p.name}</span></span>
                                </button>
                            ))}
                        </div>
                    </section>
                )}

                {dataError && <p role="alert" className="mb-6 rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-500">{dataError}</p>}

                {/* Info do projeto atual */}
                {currentProject && (
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                        <div className="bg-surface border border-surface-border rounded-2xl p-4">
                            <p className="text-xs font-semibold text-foreground/50 mb-1">Cliente</p>
                            <p className="text-sm font-medium text-foreground truncate">{currentProject.profiles?.name || "—"}</p>
                        </div>
                        <div className="bg-surface border border-surface-border rounded-2xl p-4">
                            <p className="text-xs font-semibold text-foreground/50 mb-1">Etapas</p>
                            <p className="text-sm font-medium text-foreground">{steps.length} total</p>
                        </div>
                        <div className="bg-surface border border-surface-border rounded-2xl p-4">
                            <p className="text-xs font-semibold text-foreground/50 mb-1">Concluídas</p>
                            <p className="text-sm font-medium text-emerald-500">{completedSteps} etapa(s)</p>
                        </div>
                        <div className="bg-surface border border-surface-border rounded-2xl p-4 relative overflow-hidden">
                            <p className="text-xs font-semibold text-foreground/50 mb-1">Progresso</p>
                            <p className="text-sm font-medium text-accent">{taskProgress.hasTasks ? `${progressPct}%` : "Sem tarefas · 0%"}</p>
                            <div className="absolute bottom-0 left-0 h-1 bg-accent/20 w-full">
                                <div className="h-full bg-accent transition-all" style={{ width: `${progressPct}%` }} />
                            </div>
                            <p className="mt-2 text-xs text-foreground/60">{taskProgress.completedTasks} de {taskProgress.totalTasks} tarefas concluídas</p>
                        </div>
                    </div>
                )}

                {/* Banner de aviso */}
                {currentProject?.timeline_requested && steps.length === 0 && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="bg-amber-500/10 border border-amber-500/25 rounded-2xl p-5 mb-8 flex items-start gap-3 text-amber-500"
                    >
                        <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                        <div>
                            <h4 className="font-semibold text-sm">Este cliente está aguardando o cronograma</h4>
                            <p className="text-xs opacity-80 mt-1">
                                Ele pediu o cronograma na área dele. Assim que você adicionar a primeira etapa, ele já passa a ver e sai da fila de espera.
                            </p>
                        </div>
                    </motion.div>
                )}

                {/* Lista de etapas */}
                <div className="flex flex-col gap-4">
                    <AnimatePresence>
                        {steps.map((step, index) => (
                            <motion.div
                                key={step.id}
                                initial={{ opacity: 0, x: -20 }}
                                animate={{ opacity: 1, x: 0 }}
                                exit={{ opacity: 0, x: 20 }}
                                className="bg-surface border border-surface-border rounded-2xl overflow-hidden shadow-sm group"
                            >
                                {/* Barra de status colorida no topo */}
                                <div className={`h-1 w-full ${
                                    step.status === 'completed' ? 'bg-emerald-500' :
                                    step.status === 'current' ? 'bg-accent' :
                                    'bg-surface-border'
                                }`} />

                                <div className="p-6 flex items-start gap-5">
                                    {/* Ícone de status */}
                                    <div className={`mt-1 w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                                        step.status === 'completed' ? 'bg-emerald-500 text-white' :
                                        step.status === 'current' ? 'bg-accent text-white' :
                                        'bg-background border border-surface-border text-foreground/30'
                                    }`}>
                                        {step.status === 'completed' ? <CheckCircle2 className="w-5 h-5" /> :
                                         step.status === 'current' ? <Clock className="w-5 h-5" /> :
                                         <Circle className="w-5 h-5" />}
                                    </div>

                                    {/* Campos editáveis */}
                                    <div className="flex-1 grid grid-cols-1 md:grid-cols-3 gap-4">
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs font-semibold text-foreground/50">Título</label>
                                            <input
                                                value={step.title}
                                                onChange={(e) => setSteps(steps.map(s => s.id === step.id ? { ...s, title: e.target.value } : s))}
                                                onBlur={(e) => handleUpdateStep(step.id, { title: e.target.value })}
                                                className="bg-transparent text-foreground font-medium text-base outline-none focus:text-accent transition-colors border-b border-transparent focus:border-surface-border pb-1"
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs font-semibold text-foreground/50">Data prevista</label>
                                            <input
                                                value={step.date}
                                                onChange={(e) => setSteps(steps.map(s => s.id === step.id ? { ...s, date: e.target.value } : s))}
                                                onBlur={(e) => handleUpdateStep(step.id, { date: e.target.value })}
                                                className="bg-transparent text-foreground font-medium text-sm outline-none focus:text-accent transition-colors border-b border-transparent focus:border-surface-border pb-1"
                                            />
                                        </div>
                                        <div className="flex flex-col gap-1">
                                            <label className="text-xs font-semibold text-foreground/50">Status</label>
                                            <StatusSelect full label="Status da etapa" value={step.status} onChange={(v) => handleUpdateStep(step.id, { status: v })} options={[
                                                { value: "upcoming", label: "Aguardando", tone: "neutral" },
                                                { value: "current", label: "Em andamento", tone: "progress" },
                                                { value: "completed", label: "Concluída", tone: "success" },
                                            ]} />
                                        </div>
                                        <div className="md:col-span-3 flex flex-col gap-1">
                                            <label className="text-xs font-semibold text-foreground/50">Descrição</label>
                                            <textarea
                                                value={step.description}
                                                onChange={(e) => setSteps(steps.map(s => s.id === step.id ? { ...s, description: e.target.value } : s))}
                                                onBlur={(e) => handleUpdateStep(step.id, { description: e.target.value })}
                                                placeholder="O que será feito nesta etapa (o cliente vê este texto)" className="w-full bg-transparent text-foreground/70 text-sm outline-none resize-none placeholder:text-foreground/35 focus:text-foreground transition-colors mt-1 border-b border-transparent focus:border-surface-border pb-1"
                                                rows={2}
                                            />
                                        </div>

                                        {/* Campo para Foto/URL de Progresso */}
                                        <div className="md:col-span-3 flex flex-col gap-2 border-t border-surface-border/50 pt-4">
                                            <label className="text-xs font-semibold text-foreground/50 flex items-center gap-1.5">
                                                <ImageIcon className="w-3.5 h-3.5" /> Imagem de progresso (opcional)
                                            </label>
                                            <div className="flex items-center gap-3">
                                                <input
                                                    value={step.photo_url || ""}
                                                    onChange={(e) => setSteps(steps.map(s => s.id === step.id ? { ...s, photo_url: e.target.value } : s))}
                                                    onBlur={(e) => handleUpdateStep(step.id, { photo_url: e.target.value })}
                                                    placeholder="Cole o link de um print do andamento"
                                                    className="flex-1 bg-background border border-surface-border p-3 rounded-xl text-xs text-foreground font-medium outline-none focus:border-accent transition-colors"
                                                />
                                                {step.photo_url && (
                                                    <div className="w-20 aspect-video rounded-lg overflow-hidden border border-surface-border bg-background shrink-0">
                                                        <ProgressiveImage src={step.photo_url} alt="Preview" className="w-full h-full object-cover" />
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Controles de ação */}
                                    <div className="flex flex-col gap-2 shrink-0 md:opacity-0 group-hover:opacity-100 transition-opacity">
                                        <button
                                            id={`move-up-${step.id}`}
                                            onClick={() => handleMoveStep(index, 'up')}
                                            disabled={index === 0}
                                            className="p-2 bg-surface-border/30 hover:bg-surface-border text-foreground/50 hover:text-foreground rounded-xl transition-all disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            <ChevronUp className="w-4 h-4" />
                                        </button>
                                        <button
                                            id={`move-down-${step.id}`}
                                            onClick={() => handleMoveStep(index, 'down')}
                                            disabled={index === steps.length - 1}
                                            className="p-2 bg-surface-border/30 hover:bg-surface-border text-foreground/50 hover:text-foreground rounded-xl transition-all disabled:opacity-20 disabled:cursor-not-allowed cursor-pointer"
                                        >
                                            <ChevronDown className="w-4 h-4" />
                                        </button>
                                        <div className="w-px h-3 bg-surface-border/50 mx-auto" />
                                        <button
                                            id={`delete-step-${step.id}`}
                                            onClick={() => handleDeleteStep(step.id)}
                                            className="p-2 bg-red-500/10 text-red-500 hover:bg-red-500 hover:text-white rounded-xl transition-all cursor-pointer"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>

                                {/* Indicador de salvamento */}
                                {saving === step.id && (
                                    <div className="px-6 pb-3 flex items-center gap-2 text-xs font-semibold text-emerald-500">
                                        <Save className="w-3 h-3 animate-pulse" /> Salvando...
                                    </div>
                                )}
                            </motion.div>
                        ))}
                    </AnimatePresence>

                    <button
                        id="add-timeline-step-btn"
                        onClick={handleAddStep}
                        className="mt-2 p-4 border border-dashed border-surface-border rounded-2xl text-foreground/60 hover:text-accent hover:border-accent/40 transition-all flex items-center justify-center gap-3 font-semibold cursor-pointer bg-surface/20 hover:bg-accent/3"
                    >
                        <Plus className="w-4 h-4" /> Adicionar etapa
                    </button>
                </div>

                {steps.length === 0 && !currentProject?.timeline_requested && (
                    <div className="flex flex-col items-center justify-center py-20 text-center opacity-30">
                        <Calendar className="w-16 h-16 mb-4" />
                        <p className="font-semibold text-sm">Nenhuma etapa cadastrada</p>
                    </div>
                )}
            </div>
        </div>
    );
}

export default function AdminTimeline() {
    return (
        <Suspense fallback={<PageSkeleton variant="timeline" />}>
            <AdminTimelineContent />
        </Suspense>
    );
}

/** Aguardando = o cliente pediu cronograma e o projeto ainda não tem nenhuma etapa. */
function isWaiting(p: any) {
    return Boolean(p?.timeline_requested) && !(p?.timeline_steps_count > 0);
}

const fold = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function ProjectPicker({ projects, value, onChange }: { projects: any[]; value: string; onChange: (id: string) => void }) {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState("");
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const down = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
        const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("pointerdown", down); document.addEventListener("keydown", key);
        return () => { document.removeEventListener("pointerdown", down); document.removeEventListener("keydown", key); };
    }, [open]);
    const current = projects.find((p) => p.id === value);
    const list = projects
        .filter((p) => !q || fold(`${p.name} ${p.profiles?.name ?? ""} ${p.profiles?.email ?? ""}`).includes(fold(q)))
        .sort((a, b) => Number(isWaiting(b)) - Number(isWaiting(a)));
    return (
        <div ref={box} className="relative w-full md:w-80">
            <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((o) => !o)}
                className={`flex h-11 w-full items-center gap-3 rounded-lg border bg-surface px-3 text-left transition-colors ${open ? "border-accent ring-2 ring-accent/20" : "border-surface-border hover:border-foreground/25"}`}>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-foreground">{current?.name ?? "Escolha um projeto"}</span>
                    <span className="block truncate text-xs text-foreground/55">{current?.profiles?.name || current?.profiles?.email || ""}</span>
                </span>
                {current && isWaiting(current) && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">Aguardando</span>}
                <ChevronDown className={`h-4 w-4 shrink-0 text-foreground/50 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
            {open && (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-full overflow-hidden rounded-xl border border-surface-border bg-surface shadow-xl">
                    <div className="flex items-center gap-2 border-b border-surface-border px-3">
                        <Search className="h-3.5 w-3.5 text-foreground/45" />
                        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar projeto ou cliente" className="h-10 flex-1 bg-transparent text-[13px] outline-none placeholder:text-foreground/40" />
                    </div>
                    <ul role="listbox" className="custom-scrollbar max-h-72 overflow-y-auto p-1">
                        {list.length === 0 && <li className="px-3 py-6 text-center text-xs text-foreground/50">Nenhum projeto encontrado</li>}
                        {list.map((p) => (
                            <li key={p.id} role="option" aria-selected={p.id === value}>
                                <button type="button" onClick={() => { onChange(p.id); setOpen(false); setQ(""); }}
                                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-foreground/[0.06] ${p.id === value ? "bg-foreground/[0.05]" : ""}`}>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-[13px] font-medium text-foreground">{p.name}</span>
                                        <span className="block truncate text-xs text-foreground/55">{p.profiles?.name || p.profiles?.email || "Sem cliente"} · {p.timeline_steps_count ? `${p.timeline_steps_count} etapa(s)` : "sem etapas"}</span>
                                    </span>
                                    {isWaiting(p) && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">Aguardando</span>}
                                    {p.id === value && <Check className="h-3.5 w-3.5 text-accent" />}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
