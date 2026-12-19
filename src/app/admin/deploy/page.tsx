/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/set-state-in-effect, react-hooks/immutability */
"use client";
import { SelectMenu } from "@/components/ui/select-menu";
import { ProgressiveImage } from "@/components/ui/progressive-image";
import { useState, useEffect, useRef } from "react";
import { supabase } from "@/lib/supabase";
import { deployToVercel } from "@/lib/vercel";
import { safeExternalHttpUrl } from "@/lib/external-url";
import { getPublicSiteUrl } from "@/lib/commerce/marketplace-simulation.mjs";
import {
    Rocket,
    ExternalLink,
    X,
    UploadCloud,
    FolderOpen,
    Plus,
    Trash2,
    Settings2,
    Monitor,
    Zap,
    Loader2,
    BarChart3,
    Image as ImageIcon,
    Eye,
    EyeOff,
    Link as LinkIcon,
    Search,
    FileText,
    Copy,
    Check,
    User
} from "lucide-react";
import { LIVE_STAGE, PROJECT_STAGES, isProjectCancelled, projectStage } from "@/lib/project-stage";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { PageSkeleton } from "@/components/ui/skeleton";

export default function AdminDeploy() {
    const [projects, setProjects] = useState<any[]>([]);
    const [initialLoading, setInitialLoading] = useState(true);
    const [projectsError, setProjectsError] = useState<string | null>(null);
    const [filesError, setFilesError] = useState<string | null>(null);
    const [uploadsAvailable, setUploadsAvailable] = useState(false);
    const [deployingId, setDeployingId] = useState<string | null>(null);
    const [vercelDeployingId, setVercelDeployingId] = useState<string | null>(null);
    const [vercelDeployAction, setVercelDeployAction] = useState<"preview" | "production" | null>(null);
    const [deploymentSuccessId, setDeploymentSuccessId] = useState<string | null>(null);
    const [configProjectId, setConfigProjectId] = useState<string | null>(null);
    const [projectFiles, setProjectFiles] = useState<any[]>([]);
    const [profiles, setProfiles] = useState<any[]>([]);
    const [filteredProfiles, setFilteredProfiles] = useState<any[]>([]);
    const [profileSearch, setProfileSearch] = useState("");
    const [selectedProfile, setSelectedProfile] = useState<any>(null);
    const [copiedField, setCopiedField] = useState<string | null>(null);

    // Novas variáveis de estado para Busca e Filtros
    const [projectSearch, setProjectSearch] = useState("");
    const [deployFilter, setDeployFilter] = useState<"all" | "active" | "disabled">("all");

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [newProject, setNewProject] = useState({ name: '', email: '', domain: '' });

    const fileInputRef = useRef<HTMLInputElement>(null);
    const deploymentSuccessTimerRef = useRef<number | null>(null);
    const prefersReducedMotion = useReducedMotion();

    const loadProjects = async () => {
        try {
            const res = await fetch('/api/admin/projects');
            const json = await res.json();
            if (!res.ok) throw new Error(json.error || "Não foi possível carregar os projetos.");
            setProjects(json.projects || []);
            setProjectsError(null);
        } catch (err) {
            setProjects([]);
            setProjectsError(err instanceof Error ? err.message : "Não foi possível carregar os projetos.");
        } finally {
            setInitialLoading(false);
        }
    };

    useEffect(() => {
        loadProjects();
        loadProfiles();
    }, []);

    useEffect(() => () => {
        if (deploymentSuccessTimerRef.current !== null) {
            window.clearTimeout(deploymentSuccessTimerRef.current);
        }
    }, []);

    const loadProfiles = async () => {
        try {
            const res = await fetch('/api/admin/clients');
            if (res.ok) {
                const json = await res.json();
                setProfiles(json.clients || []);
                setFilteredProfiles(json.clients || []);
            }
        } catch (err) {
            console.error("Erro ao carregar clientes:", err);
        }
    };

    useEffect(() => {
        if (!profileSearch.trim()) {
            setFilteredProfiles(profiles);
        } else {
            const low = profileSearch.toLowerCase();
            setFilteredProfiles(profiles.filter(p =>
                (p.name?.toLowerCase().includes(low)) || (p.email?.toLowerCase().includes(low))
            ));
        }
    }, [profileSearch, profiles]);

    const updateProjectField = async (id: string, field: string, value: any) => {
        try {
            const res = await fetch(`/api/admin/projects/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ [field]: value })
            });

            if (res.ok) {
                loadProjects();
            } else {
                const errJson = await res.json().catch(() => ({}));
                alert("Erro ao atualizar: " + (errJson.error || "Falha na requisição"));
            }
        } catch (err: any) {
            console.error("Error updating project field:", err);
            alert("Erro ao atualizar: " + (err?.message || "Erro de rede"));
        }
    };

    const loadProjectFiles = async (projectId: string) => {
        setFilesError(null);
        setProjectFiles([]);
        setUploadsAvailable(false);
        try {
            const result = await listProjectFiles(projectId);
            setProjectFiles(result.files);
            setUploadsAvailable(result.uploadsAvailable);
        } catch (error) {
            setFilesError(error instanceof Error ? error.message : 'Não foi possível listar os arquivos.');
            setUploadsAvailable(false);
        }
    };

    const listProjectFiles = async (projectId: string) => {
        const response = await fetch(`/api/admin/projects/${projectId}/files`, { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Não foi possível listar os arquivos.');
        return result as { files: { name: string; bucket: string; legacy: boolean }[]; uploadsAvailable: boolean };
    };

    const downloadProjectFile = async (projectId: string, file: { name: string; bucket: string }) => {
        const query = new URLSearchParams({ bucket: file.bucket, name: file.name });
        const response = await fetch(`/api/admin/projects/${projectId}/files?${query}`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Não foi possível baixar todos os arquivos. A publicação foi interrompida.');
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 32768) {
            binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
        }
        return { file: file.name, data: btoa(binary), encoding: 'base64' as const };
    };

    useEffect(() => {
        if (configProjectId) loadProjectFiles(configProjectId);
    }, [configProjectId]);

    const copyToClipboard = (text: string, field: string) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const handleCreateProject = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!selectedProfile) {
            alert("Selecione um cliente na lista abaixo.");
            return;
        }

        try {
            const res = await fetch('/api/admin/projects', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: newProject.name,
                    client_id: selectedProfile.id,
                    deploy_url: newProject.domain || 'susanoo-waiting.host',
                    show_in_gallery: false
                })
            });

            if (res.ok) {
                setIsModalOpen(false);
                setNewProject({ name: '', email: '', domain: '' });
                setSelectedProfile(null);
                setProfileSearch("");
                loadProjects();
            } else {
                const errJson = await res.json().catch(() => ({}));
                alert("Erro ao criar projeto: " + (errJson.error || "Falha ao criar projeto"));
            }
        } catch (err: any) {
            alert("Erro ao criar projeto: " + (err?.message || "Erro de rede"));
        }
    };

    const handleDeleteProject = async (id: string) => {
        if (!confirm("Deletar PROJETO permanentemente?")) return;
        try {
            const res = await fetch(`/api/admin/projects/${id}`, { method: 'DELETE' });
            if (res.ok) {
                loadProjects();
                setConfigProjectId(null);
            } else {
                const errJson = await res.json().catch(() => ({}));
                alert("Erro ao excluir: " + (errJson.error || "Falha ao excluir projeto"));
            }
        } catch (err: any) {
            alert("Erro ao excluir: " + (err?.message || "Erro de rede"));
        }
    };

    const handlePreview = (proj: any) => {
        const previewUrl = safeExternalHttpUrl(proj.preview_url);
        if (!previewUrl) {
            alert("Preview disponível após gerar um deployment de preview.");
            return;
        }
        window.open(previewUrl, "_blank", "noopener,noreferrer");
    };

    const handleCreatePreview = async (project: any) => {
        try {
            setVercelDeployingId(project.id);
            setVercelDeployAction("preview");
            const { files: fileItems } = await listProjectFiles(project.id);
            if (fileItems.length === 0) {
                alert("Não há arquivos privados para gerar o preview.");
                return;
            }
            const fileContents = await Promise.all(fileItems.map(file => downloadProjectFile(project.id, file)));
            const files = fileContents;
            if (!files.length) throw new Error("Não foi possível ler os arquivos privados do projeto.");
            const deployment = await deployToVercel(project.id, files, "preview");
            const saved = await fetch(`/api/admin/projects/${project.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ preview_url: deployment.url }),
            });
            if (!saved.ok) throw new Error("O preview foi criado, mas sua URL não pôde ser salva.");
            await loadProjects();
            alert("Preview pronto. Use o botão Preview para abrir a implantação isolada.");
        } catch (error: unknown) {
            alert(error instanceof Error ? error.message : "Falha ao gerar preview.");
        } finally {
            setVercelDeployingId(null);
            setVercelDeployAction(null);
        }
    };

    const handleDeploy = async (project: any) => {
        try {
            setVercelDeployingId(project.id);
            setVercelDeployAction("production");
            setDeploymentSuccessId(null);
            if (deploymentSuccessTimerRef.current !== null) {
                window.clearTimeout(deploymentSuccessTimerRef.current);
                deploymentSuccessTimerRef.current = null;
            }

            // 1. Buscar arquivos do Repositório (Supabase Storage)
            const { files: fileItems } = await listProjectFiles(project.id);

            if (fileItems.length === 0) {
                alert("Erro: O Repositório está vazio. Envie os arquivos (HTML/CSS) no Gerenciador antes de publicar.");
                return;
            }

            // 2. Baixar o conteúdo binário e converter para texto
            const fileContents = await Promise.all(fileItems.map(file => downloadProjectFile(project.id, file)));

            const validFiles = fileContents;

            if (validFiles.length === 0) {
                alert("Erro ao processar arquivos do repositório.");
                return;
            }

            // 3. Chamar a Server Action da Vercel
            const deployResult = await deployToVercel(project.id, validFiles);

            // 4. Salvar o novo link na base de dados
            await updateProjectField(project.id, 'deploy_url', deployResult.url);
            setDeploymentSuccessId(project.id);
            deploymentSuccessTimerRef.current = window.setTimeout(() => {
                setDeploymentSuccessId((currentId) => currentId === project.id ? null : currentId);
                deploymentSuccessTimerRef.current = null;
            }, 2400);

        } catch (err: any) {
            console.error(err);
            alert(`Não foi possível publicar: ${err.message || 'Erro de conexão com Vercel'}`);
        } finally {
            setVercelDeployingId(null);
            setVercelDeployAction(null);
        }
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file || !configProjectId) return;
        if (!uploadsAvailable) { alert('O bucket privado precisa estar configurado antes de novos uploads. Os arquivos legados foram preservados.'); return; }
        if (/[\\/]/.test(file.name) || file.name.includes('..')) { alert('Nome de arquivo inválido.'); return; }
        const { error } = await supabase.storage.from('project_files_private').upload(`${configProjectId}/${file.name}`, file, {
            upsert: true,
            contentType: file.name.endsWith('.html') ? 'text/html' : (file.name.endsWith('.css') ? 'text/css' : undefined)
        });
        if (error) alert(`Falha ao enviar arquivo: ${error.message}`);
        else loadProjectFiles(configProjectId);
    };

    const filteredProjects = projects.filter(proj => {
        const matchesSearch = proj.name?.toLowerCase().includes(projectSearch.toLowerCase());
        const hasVercel = proj.deploy_url && proj.deploy_url !== 'susanoo-waiting.host' && proj.deploy_url.trim() !== '';

        if (deployFilter === "active") {
            return matchesSearch && hasVercel;
        }
        if (deployFilter === "disabled") {
            return matchesSearch && !hasVercel;
        }
        return matchesSearch;
    });

    if (initialLoading) return <PageSkeleton variant="admin-deploy" />;

    return (
        <div className="custom-scrollbar flex h-full flex-1 flex-col overflow-x-hidden overflow-y-auto bg-[#050505] p-4 font-sans text-white sm:p-8">

            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-16 px-4">
                <div>
                   <h1 className="text-7xl font-semibold tracking-tighter text-white leading-none">
                       Publicação
                   </h1>
                   <p className="mt-3 text-sm text-foreground/60">Publique os sites dos clientes, gere prévias e acompanhe o andamento de cada um.</p>
                </div>
                <button onClick={() => setIsModalOpen(true)} className="bg-white text-black font-semibold px-12 py-5 rounded-[24px] hover:scale-105 transition-all text-xs shadow-3xl">
                   NOVA OPERAÇÃO
                </button>
            </div>

            {projectsError && <div role="alert" className="mb-6 rounded-xl border border-red-500/30 bg-red-500/5 p-4 text-sm text-red-400">{projectsError}<button onClick={() => void loadProjects()} className="ml-2 underline">Tentar novamente</button></div>}

            {/* Barra de Busca e Filtros de Status */}
            <div className="flex flex-col lg:flex-row gap-6 items-center justify-between mb-10 bg-[#0c0c0d] border border-surface-border p-6 rounded-[30px] shadow-xl">
                <div className="relative w-full lg:max-w-md">
                    <Search className="w-5 h-5 absolute left-5 top-1/2 -translate-y-1/2 text-white/20" />
                    <input
                       type="text"
                       value={projectSearch}
                       onChange={(e) => setProjectSearch(e.target.value)}
                       placeholder="Buscar projeto…"
                       className="w-full bg-[#050505] border border-surface-border rounded-2xl py-4 pl-14 pr-6 text-sm font-bold text-white focus:border-accent outline-none transition-all placeholder:text-white/20"
                    />
                </div>

                <div className="flex bg-[#050505] p-1 border border-surface-border rounded-2xl w-full lg:w-auto">
                    <button
                        onClick={() => setDeployFilter("all")}
                        className={`flex-1 lg:flex-none px-6 py-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${deployFilter === "all" ? 'bg-accent text-white shadow-lg' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
                    >
                        Todos ({projects.length})
                    </button>
                    <button
                        onClick={() => setDeployFilter("active")}
                        className={`flex-1 lg:flex-none px-6 py-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${deployFilter === "active" ? 'bg-accent text-white shadow-lg' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
                    >
                        Ativos ({projects.filter(p => p.deploy_url && p.deploy_url !== 'susanoo-waiting.host' && p.deploy_url.trim() !== '').length})
                    </button>
                    <button
                        onClick={() => setDeployFilter("disabled")}
                        className={`flex-1 lg:flex-none px-6 py-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${deployFilter === "disabled" ? 'bg-accent text-white shadow-lg' : 'text-white/40 hover:text-white hover:bg-white/5'}`}
                    >
                        Sem Vercel ({projects.filter(p => !p.deploy_url || p.deploy_url === 'susanoo-waiting.host' || p.deploy_url.trim() === '').length})
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-8">
                {filteredProjects.map((proj) => (
                    <motion.div layout key={proj.id} className="bg-[#0c0c0d] border border-surface-border rounded-[40px] p-8 flex flex-col relative group overflow-hidden shadow-2xl">

                        <div className="flex items-start justify-between mb-8">
                            <div className="flex-1">
                                <h2 className="text-3xl font-semibold text-white tracking-tighter mb-2 truncate max-w-[200px]">{proj.name}</h2>
                                {isProjectCancelled(proj) ? (
                                    <div className="flex items-center gap-2">
                                        <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
                                        <span className="text-xs font-medium text-foreground/70">Cancelado · compra estornada</span>
                                    </div>
                                ) : proj.deploy_url ? (
                                    <div className="flex items-center gap-2">
                                        <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                        <span className="text-xs font-medium text-foreground/70">No ar</span>
                                    </div>
                                ) : (
                                    <div className="inline-flex items-center gap-2 text-xs text-foreground/60">
                                        Etapa
                                        <SelectMenu
                                            ariaLabel="Etapa do projeto"
                                            className="min-w-40"
                                            triggerClassName="h-8 rounded-lg px-2.5 text-xs"
                                            value={String(projectStage(proj, proj.task_progress?.hasTasks, proj.task_progress?.progressPercent))}
                                            onChange={(v) => updateProjectField(proj.id, 'status', PROJECT_STAGES[Number(v)].key)}
                                            options={PROJECT_STAGES.slice(0, LIVE_STAGE).map((st, i) => ({ value: String(i), label: st.label }))}
                                        />
                                    </div>
                                )}
                            </div>
                            <button onClick={() => setConfigProjectId(proj.id)} className="p-4 bg-white/5 hover:bg-white/10 rounded-2xl transition-all">
                                <Settings2 className="w-5 h-5 text-white" />
                            </button>
                        </div>

                        {/* Link de Produção (Demandado pelo User) */}
                        <div className="bg-[#050505] p-5 rounded-2xl border border-surface-border mb-6 flex items-center justify-between group/link">
                            <div className="flex flex-col">
                                <span className="text-xs font-semibold text-foreground/55 mb-1">Endereço publicado</span>
                                <span className="text-[11px] font-bold text-foreground/55 truncate max-w-[150px]">{proj.deploy_url || 'Sem host'}</span>
                            </div>
                            {proj.deploy_url && (
                                <button onClick={() => {
                                    const url = getPublicSiteUrl({ deploy_url: proj.deploy_url });
                                    if (url) window.open(url, "_blank", "noopener,noreferrer");
                                }} className="p-2 bg-accent/10 rounded-lg text-accent hover:scale-110 transition-transform">
                                    <ExternalLink className="w-4 h-4"/>
                                </button>
                            )}
                        </div>

                        {/* Barra de Progresso Simples */}
                        <div className="mb-10">
                            <div className="flex justify-between items-end mb-3">
                                <span className="text-xs font-semibold text-foreground/60">Progresso por tarefas</span>
                                <span className="text-xl font-semibold text-white">{proj.task_progress?.hasTasks ? `${proj.task_progress.progressPercent}%` : "0%"}</span>
                            </div>
                            <div className="w-full h-1 bg-white/5 rounded-lg overflow-hidden">
                                <div className="h-full bg-accent transition-all" style={{ width: `${proj.task_progress?.progressPercent ?? 0}%` }} />
                            </div>
                            <p className="mt-2 text-xs text-foreground/65">{proj.task_progress?.hasTasks ? `${proj.task_progress.completedTasks} de ${proj.task_progress.totalTasks} tarefas concluídas` : "Sem tarefas cadastradas"}</p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <button
                                onClick={() => handlePreview(proj)}
                                className="py-4 rounded-2xl font-semibold text-xs bg-white text-black hover:bg-neutral-200 transition-all"
                            >
                                Preview
                            </button>
                            <button
                                onClick={() => handleCreatePreview(proj)}
                                disabled={vercelDeployingId === proj.id}
                                className="py-4 rounded-2xl font-semibold text-xs bg-white/10 text-white hover:bg-white/15 transition-all disabled:opacity-50"
                            >
                                Gerar prévia
                            </button>
                            <motion.button
                                onClick={() => handleDeploy(proj)}
                                disabled={vercelDeployingId === proj.id || deploymentSuccessId === proj.id}
                                aria-live="polite"
                                aria-busy={vercelDeployingId === proj.id && vercelDeployAction === "production"}
                                aria-label={vercelDeployingId === proj.id && vercelDeployAction === "production" ? "Publicando site" : deploymentSuccessId === proj.id ? "Site publicado" : "Publicar site"}
                                animate={{ width: vercelDeployingId === proj.id && vercelDeployAction === "production" ? 48 : deploymentSuccessId === proj.id ? 144 : "100%" }}
                                transition={prefersReducedMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 22 }}
                                className={`min-w-0 h-11 rounded-full font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:cursor-not-allowed ${deploymentSuccessId === proj.id ? "bg-emerald-400 text-emerald-950 disabled:opacity-100" : "bg-accent text-white disabled:opacity-50"} ${vercelDeployingId === proj.id || deploymentSuccessId === proj.id ? "" : "hover:scale-105"}`}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    {vercelDeployingId === proj.id && vercelDeployAction === "production" ? (
                                        <motion.span key="deploy-loading" initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }} className="flex items-center justify-center" aria-hidden="true">
                                            <Loader2 className="h-4 w-4 motion-safe:animate-spin" />
                                        </motion.span>
                                    ) : deploymentSuccessId === proj.id ? (
                                        <motion.span key="deploy-success" initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }} className="flex items-center justify-center gap-2">
                                            <motion.span initial={prefersReducedMotion ? false : { scale: 0.65, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={prefersReducedMotion ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 16, delay: 0.08 }} className="flex shrink-0">
                                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                            </motion.span>
                                            <span>Publicado</span>
                                        </motion.span>
                                    ) : (
                                        <motion.span key="deploy-idle" initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}>
                                            Deploy
                                        </motion.span>
                                    )}
                                </AnimatePresence>
                            </motion.button>
                        </div>

                    </motion.div>
                ))}
            </div>

            {/* MODAL DE CONFIGURAÇÃO (VER MAIS / CARD NOVO) */}
            <AnimatePresence>
                {configProjectId && (
                    <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[500] flex items-center justify-center p-6 md:p-10">
                        <motion.div
                            initial={{ opacity: 0, scale: 0.9, y: 30 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.9, y: 30 }}
                            className="bg-[#0c0c0d] border border-surface-border rounded-[60px] w-full max-w-5xl max-h-[90vh] overflow-y-auto custom-scrollbar p-10 md:p-16 relative"
                        >
                            <button onClick={() => setConfigProjectId(null)} className="absolute top-12 right-12 text-foreground/55 hover:text-white p-2">
                                <X className="w-10 h-10"/>
                            </button>

                            {projects.find(p => p.id === configProjectId) && (
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-16">
                                    {/* Esquerda: Detalhes e Status */}
                                    <div className="lg:col-span-12">
                                        <h2 className="text-6xl font-semibold text-white tracking-tighter mb-4">{projects.find(p => p.id === configProjectId).name}</h2>
                                        <div className="flex items-center gap-4 mb-8">
                                            <span className="text-xs font-semibold text-accent border border-accent/20 bg-accent/5 px-4 py-1.5 rounded-full">Configuration Mode</span>
                                            <button onClick={() => handleDeleteProject(configProjectId)} className="flex items-center gap-2 text-red-500/50 hover:text-red-500 text-xs font-semibold bg-red-500/5 p-2 px-4 rounded-full transition-all cursor-pointer">
                                                <Trash2 className="w-4 h-4" /> Deletar Projeto
                                            </button>
                                        </div>

                                        {/* Identificação do Produto (ID) */}
                                        <div className="bg-[#050505] p-8 rounded-[32px] border border-surface-border mb-6">
                                            <h4 className="text-xs font-semibold text-foreground/55 flex items-center gap-3 mb-4"><User className="w-5 h-5"/> Identificação do Produto</h4>
                                            <div className="space-y-3">
                                                <div>
                                                    <p className="text-xs font-semibold text-foreground/55 mb-1.5">ID do Produto (project_id)</p>
                                                    <div className="flex items-center gap-3 bg-[#0c0c0d] border border-surface-border rounded-2xl p-4">
                                                        <code className="flex-1 text-xs font-mono text-foreground/50 truncate">{configProjectId}</code>
                                                        <button
                                                            id="copy-project-id-btn"
                                                            onClick={() => copyToClipboard(configProjectId, 'project_id')}
                                                            className="shrink-0 p-2 hover:bg-white/10 rounded-lg transition-colors cursor-pointer text-foreground/55 hover:text-white"
                                                        >
                                                            {copiedField === 'project_id' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                                                        </button>
                                                    </div>
                                                </div>
                                                <div>
                                                    <p className="text-xs font-semibold text-foreground/55 mb-1.5">ID do Cliente (client_id)</p>
                                                    <div className="flex items-center gap-3 bg-[#0c0c0d] border border-surface-border rounded-2xl p-4">
                                                        <code className="flex-1 text-xs font-mono text-foreground/50 truncate">{projects.find(p => p.id === configProjectId)?.client_id || '—'}</code>
                                                        <button
                                                            id="copy-client-id-btn"
                                                            onClick={() => copyToClipboard(projects.find(p => p.id === configProjectId)?.client_id || '', 'client_id')}
                                                            className="shrink-0 p-2 hover:bg-white/10 rounded-lg transition-colors cursor-pointer text-foreground/55 hover:text-white"
                                                        >
                                                            {copiedField === 'client_id' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                                                        </button>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>

                                        {/* Domain Edit Field */}
                                        <div className="bg-[#050505] p-8 rounded-[32px] border border-surface-border mb-6 flex flex-col gap-4">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-xs font-semibold text-foreground/55 flex items-center gap-3"><LinkIcon className="w-5 h-5"/> Domínio Customizado</h4>
                                                <span className="text-xs font-semibold text-foreground/55">Pressione Enter para Salvar</span>
                                            </div>
                                            <input
                                                type="text"
                                                defaultValue={projects.find(p => p.id === configProjectId).deploy_url || ''}
                                                placeholder="exemplo.com.br"
                                                className="w-full bg-[#0c0c0d] p-6 rounded-2xl text-xl font-bold text-white border border-surface-border focus:border-accent outline-none"
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                        updateProjectField(configProjectId, 'deploy_url', (e.target as HTMLInputElement).value);
                                                    }
                                                }}
                                            />
                                        </div>

                                        {/* Description Edit Field */}
                                        <div className="bg-[#050505] p-8 rounded-[32px] border border-surface-border mb-12 flex flex-col gap-4">
                                            <div className="flex items-center justify-between">
                                                <h4 className="text-xs font-semibold text-foreground/55 flex items-center gap-3"><FileText className="w-5 h-5"/> Descrição do Projeto (Galeria/E-commerce)</h4>
                                                <span className="text-xs font-semibold text-foreground/55">Salva automaticamente ao desfocar ou Ctrl+Enter</span>
                                            </div>
                                            <textarea
                                                defaultValue={projects.find(p => p.id === configProjectId).description || ''}
                                                placeholder="Descreva as características exclusivas e funcionalidades premium do projeto para exibição na Galeria/E-commerce..."
                                                rows={4}
                                                className="w-full bg-[#0c0c0d] p-6 rounded-2xl text-base font-bold text-white border border-surface-border focus:border-accent outline-none resize-none font-sans"
                                                onBlur={(e) => {
                                                    updateProjectField(configProjectId, 'description', e.target.value);
                                                }}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' && e.ctrlKey) {
                                                        updateProjectField(configProjectId, 'description', (e.target as HTMLTextAreaElement).value);
                                                        (e.target as HTMLTextAreaElement).blur();
                                                    }
                                                }}
                                            />
                                        </div>
                                    </div>

                                    {/* Meio: Galeria (Capa) */}
                                    <div className="lg:col-span-5 space-y-10">
                                        <div className="bg-[#050505] p-10 rounded-[40px] border border-surface-border h-full">
                                            <div className="flex items-center justify-between mb-8">
                                                <h4 className="text-xs font-semibold text-foreground/55 flex items-center gap-3"><ImageIcon className="w-5 h-5"/> Vitrine Galeria</h4>
                                                <button
                                                    onClick={() => updateProjectField(configProjectId, 'show_in_gallery', !projects.find(p => p.id === configProjectId).show_in_gallery)}
                                                    className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
                                                        projects.find(p => p.id === configProjectId).show_in_gallery ? 'bg-white text-black' : 'bg-white/5 text-foreground/55'
                                                    }`}
                                                >
                                                    {projects.find(p => p.id === configProjectId).show_in_gallery ? 'Visível' : 'Oculto'}
                                                </button>
                                            </div>

                                            {projects.find(p => p.id === configProjectId).cover_url ? (
                                                <div className="relative aspect-video rounded-3xl overflow-hidden mb-6 group">
                                                    <ProgressiveImage src={projects.find(p => p.id === configProjectId).cover_url} alt={`Capa do projeto ${projects.find(p => p.id === configProjectId).name}`} className="w-full h-full object-contain grayscale group-hover:grayscale-0 transition-all duration-300" />
                                                    <button onClick={() => updateProjectField(configProjectId, 'cover_url', null)} className="absolute top-4 right-4 bg-red-500 p-2 rounded-full opacity-0 group-hover:opacity-100 transition-opacity"><X className="w-5 h-5 text-white"/></button>
                                                </div>
                                            ) : (
                                                <div className="aspect-video border-2 border-dashed border-surface-border rounded-3xl mb-6 flex items-center justify-center text-[11px] font-semibold text-foreground/55">SEM CAPA DEFINIDA</div>
                                            )}
                                            <input
                                                type="text"
                                                placeholder="Insira a URL da imagem de capa..."
                                                defaultValue={projects.find(p => p.id === configProjectId).cover_url || ''}
                                                className="w-full bg-white/5 p-5 rounded-2xl text-sm text-foreground outline-none border border-transparent focus:border-accent transition-all"
                                                onKeyDown={(e) => e.key === 'Enter' && updateProjectField(configProjectId, 'cover_url', (e.target as HTMLInputElement).value)}
                                            />
                                        </div>
                                    </div>

                                    {/* Direita: Repository (Files) */}
                                    <div className="lg:col-span-7 space-y-10">
                                        <div className="bg-[#050505] p-10 rounded-[40px] border border-surface-border h-full flex flex-col">
                                            <div className="flex items-center justify-between mb-8">
                                                <h4 className="text-xs font-semibold text-foreground/55 flex items-center gap-3"><FolderOpen className="w-5 h-5"/> Arquivos do Sistema</h4>
                                                <span className="text-xl font-semibold text-white">{projectFiles.length}</span>
                                            </div>

                                            <div className="flex-1 space-y-3 mb-8 overflow-y-auto custom-scrollbar pr-4" style={{ maxHeight: '200px' }}>
                                                {filesError && <p role="alert" className="text-sm text-red-400">{filesError}</p>}
                                                {!uploadsAvailable && !filesError && <p className="text-xs text-amber-400">Novos uploads dependem do bucket privado. Arquivos legados permanecem somente para leitura.</p>}
                                                {projectFiles.map((f, i) => (
                                                    <div key={i} className="flex items-center justify-between p-4 bg-[#0c0c0d] rounded-2xl border border-surface-border text-sm font-bold text-foreground/55">
                                                        <span>{f.name}{f.legacy ? ' · legado preservado' : ''}</span>
                                                        {!f.legacy && <button type="button" aria-label={`Excluir ${f.name}`} onClick={async () => {
                                                            if (!confirm('Excluir este arquivo privado?')) return;
                                                            const { error } = await supabase.storage.from('project_files_private').remove([`${configProjectId}/${f.name}`]);
                                                            if (error) setFilesError('Não foi possível excluir o arquivo.');
                                                            else void loadProjectFiles(configProjectId);
                                                        }}><Trash2 className="w-4 h-4 text-red-500/50 hover:text-red-500" /></button>}
                                                    </div>
                                                ))}
                                                {projectFiles.length === 0 && <p className="text-center py-10 text-xs font-semibold text-foreground/55">Nenhum arquivo no repositório</p>}
                                            </div>

                                            <button onClick={() => fileInputRef.current?.click()} className="w-full py-6 border-2 border-dashed border-surface-border rounded-3xl text-sm font-semibold text-foreground/55 hover:text-white hover:border-white/20 transition-all flex items-center justify-center gap-3">
                                                <UploadCloud className="w-5 h-5"/> Enviar Arquivos
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>

            <input type="file" hidden ref={fileInputRef} onChange={handleFileUpload} />

            {/* Modal de Criação (Ficou como estava, mas com visual mais compacto) */}
            {isModalOpen && (
                <div className="fixed inset-0 bg-black/98 z-[600] flex items-center justify-center p-10">
                    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="bg-[#0c0c0d] border border-surface-border p-16 rounded-[80px] w-full max-w-2xl relative shadow-3xl">
                        <button onClick={() => setIsModalOpen(false)} className="absolute top-12 right-12 text-foreground/55 hover:text-white"><X className="w-10 h-10"/></button>
                        <h2 className="text-3xl font-semibold text-foreground mb-8 leading-none">Novo projeto para publicar</h2>
                        <form onSubmit={handleCreateProject} className="space-y-8">
                            <div className="space-y-4">
                                <label className="text-xs font-semibold text-foreground/60 ml-4">Dados da Operação</label>
                                <input required placeholder="NOME DO PROJETO" className="w-full bg-[#050505] p-6 rounded-[30px] text-white border-2 border-surface-border focus:border-accent outline-none font-semibold text-xl transition-all" value={newProject.name} onChange={e => setNewProject({...newProject, name: e.target.value})} />
                                <input placeholder="DOMÍNIO CUSTOMIZADO (OPCIONAL)" className="w-full bg-[#050505] p-6 rounded-[30px] text-white border-2 border-surface-border focus:border-accent outline-none font-bold text-lg transition-all" value={newProject.domain} onChange={e => setNewProject({...newProject, domain: e.target.value})} />
                            </div>

                            <div className="space-y-4">
                                <label className="text-xs font-semibold text-foreground/60 ml-4">Seleção de Cliente</label>
                                <div className="bg-[#050505] p-4 rounded-[40px] border-2 border-surface-border">
                                    <div className="relative mb-4">
                                        <Search className="absolute left-6 top-1/2 -translate-y-1/2 w-5 h-5 text-foreground/20" />
                                        <input
                                            type="text"
                                            placeholder="Procurar cliente (nome ou email)..."
                                            className="w-full bg-white/5 p-5 pl-14 rounded-full text-sm outline-none border border-transparent focus:border-accent/30 transition-all font-bold"
                                            value={profileSearch}
                                            onChange={e => setProfileSearch(e.target.value)}
                                        />
                                    </div>
                                    <div className="max-h-[200px] overflow-y-auto custom-scrollbar space-y-2 px-2">
                                        {filteredProfiles.map(p => (
                                            <button
                                                key={p.id}
                                                type="button"
                                                onClick={() => setSelectedProfile(p)}
                                                className={`w-full flex items-center justify-between p-4 rounded-2xl border transition-all ${selectedProfile?.id === p.id ? 'bg-accent/10 border-accent/40 shadow-lg shadow-accent/5' : 'bg-[#0c0c0d] border-surface-border hover:border-surface-border'}`}
                                            >
                                                <div className="flex flex-col items-start">
                                                    <span className={`text-sm font-semibold ${selectedProfile?.id === p.id ? 'text-accent' : 'text-white'}`}>{p.name || 'Sem Nome'}</span>
                                                    <span className="text-xs font-bold text-foreground/20 lowercase">{p.email}</span>
                                                </div>
                                                {selectedProfile?.id === p.id && <Zap className="w-4 h-4 text-accent animate-pulse" />}
                                            </button>
                                        ))}
                                        {filteredProfiles.length === 0 && <p className="text-center py-6 text-xs font-semibold text-foreground/10">Nenhum cliente encontrado</p>}
                                    </div>
                                </div>
                            </div>

                            <button type="submit" className="w-full bg-white text-black font-semibold py-8 rounded-[40px] text-xl mt-4 hover:bg-accent hover:text-white transition-all shadow-2xl">
                                Inicializar HQ
                            </button>
                        </form>
                    </motion.div>
                </div>
            )}
        </div>
    );
}
