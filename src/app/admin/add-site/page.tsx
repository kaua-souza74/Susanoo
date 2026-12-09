"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { AddSiteForm } from "@/components/AddSiteForm";
import { PageSkeleton } from "@/components/ui/skeleton";
import { projectStage, stageLabel } from "@/lib/project-stage";

type AdminProject = {
  id: string;
  name: string;
  client_id: string;
  developer_id: string | null;
  status: string | null;
  task_progress?: { totalTasks: number; completedTasks: number; progressPercent: number; hasTasks: boolean };
  created_at: string | null;
  profiles?: { name?: string | null; email?: string | null } | null;
};

export default function AdminAddSitePage() {
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/projects", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Não foi possível carregar os projetos.");
      if (!Array.isArray(result.projects)) throw new Error("A resposta de projetos administrativos é inválida.");
      setProjects(result.projects);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Não foi possível carregar os projetos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void fetchProjects(); }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchProjects]);

  if (loading) return <PageSkeleton variant="admin-add-site" />;

  return (
    <main className="flex-1 overflow-y-auto bg-background p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-10">
        <AddSiteForm onSuccess={() => { void fetchProjects(); }} />

        <section className="rounded-3xl border border-surface-border bg-surface p-6 shadow-sm md:p-8">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
            <div><p className="text-xs font-semibold text-accent">Projetos operacionais</p><h2 className="mt-1 text-2xl font-semibold">Projetos cadastrados</h2><p className="mt-1 text-sm text-foreground/55">Projetos já contratados. A etapa é a mesma que o desenvolvedor e o cliente veem; mude em Publicação.</p></div>
            <div className="flex gap-2"><button type="button" onClick={() => void fetchProjects()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-surface-border px-3 text-xs font-bold disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Atualizar</button><Link href="/admin/deploy" className="inline-flex h-10 items-center rounded-xl bg-foreground px-4 text-xs font-bold text-background">Gerenciar status</Link></div>
          </div>
          {error && <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-500"><AlertCircle className="h-4 w-4" />{error}</div>}
          {projects.length === 0 ? <p className="rounded-xl border border-dashed border-surface-border p-8 text-center text-sm text-foreground/50">Nenhum projeto operacional foi encontrado.</p> : (
            <div className="divide-y divide-surface-border">
              {projects.map((project) => <article key={project.id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div><h3 className="font-bold">{project.name}</h3><p className="mt-1 text-xs text-foreground/50">Cliente: {project.profiles?.name || project.profiles?.email || project.client_id}{project.developer_id ? ` · Desenvolvedor atribuído` : " · Sem desenvolvedor atribuído"}</p></div><div className="text-right"><p className="inline-flex rounded-full bg-foreground/[0.06] px-2.5 py-0.5 text-xs font-medium text-foreground/80">{stageLabel(projectStage(project, project.task_progress?.hasTasks, project.task_progress?.progressPercent))}</p><p className="mt-1 text-xs text-foreground/60">Progresso: {project.task_progress?.hasTasks ? `${project.task_progress.progressPercent}% · ${project.task_progress.completedTasks}/${project.task_progress.totalTasks} tarefas` : "0% · sem tarefas"}</p></div></article>)}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-accent/15 bg-accent/5 p-5 text-sm leading-6 text-foreground/70">
          Preço, parcelamento, especificações, capa e entrega comercial não são armazenados em <code>projects</code>. O envio de templates de desenvolvedores usa <code>marketplace_templates</code> e começa pendente de moderação. A fila está em <Link className="font-bold text-accent underline" href="/admin/marketplace">Moderação do marketplace</Link>.
        </section>
      </div>
    </main>
  );
}
