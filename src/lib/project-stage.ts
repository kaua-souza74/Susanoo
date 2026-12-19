/**
 * Status único do projeto.
 *
 * A etapa é a fonte da verdade para admin, desenvolvedor e cliente. Ela fica
 * gravada em `projects.manual_progress` (0, 25, 50, 75, 100) e espelhada em
 * `projects.status` para quem ainda lê a coluna antiga. Um projeto com
 * `deploy_url` está "No ar", seja qual for a etapa gravada.
 *
 * Tarefas (A fazer, Em produção…) são itens dentro do projeto, não o status dele.
 */
export const PROJECT_STAGES = [
  { key: "briefing", label: "Briefing" },
  { key: "design", label: "Design" },
  { key: "em_desenvolvimento", label: "Desenvolvimento" },
  { key: "em_revisao", label: "Revisão" },
  { key: "publicacao", label: "Publicação" },
  { key: "publicado", label: "No ar" },
] as const;

export type ProjectStageKey = (typeof PROJECT_STAGES)[number]["key"];
export const LIVE_STAGE = PROJECT_STAGES.length - 1;

/** Compra estornada: o projeto fica guardado (chat e arquivos), mas fora do fluxo de trabalho. */
export const CANCELLED_STATUS = "cancelado";
export const isProjectCancelled = (project: { status?: string | null } | null | undefined) => project?.status === CANCELLED_STATUS;

type StageSource = { deploy_url?: string | null; manual_progress?: number | null; status?: string | null } | null | undefined;

/** Índice da etapa (0–5) a partir dos dados reais do projeto. */
export function projectStage(project: StageSource, hasTasks = false, pct = 0): number {
  if (project?.deploy_url) return LIVE_STAGE;
  const manual = Number(project?.manual_progress);
  if (Number.isFinite(manual) && manual > 0) return Math.min(LIVE_STAGE - 1, Math.round(manual / 25));
  // Etapa escolhida explicitamente (Briefing grava 0%) ou projeto marcado como no ar.
  // "em_desenvolvimento" é o valor padrão antigo de toda compra, então não conta como escolha.
  const status = String(project?.status ?? "").trim().toLowerCase();
  if (status === "briefing") return 0;
  if (stageFromStatus(status) === LIVE_STAGE) return LIVE_STAGE;
  if (hasTasks && pct >= 100) return 3;
  if (hasTasks) return 2;
  return 0;
}

/** Converte valores antigos ou novos de `projects.status` numa etapa; null se desconhecido. */
export function stageFromStatus(status?: string | null): number | null {
  const s = String(status ?? "").trim().toLowerCase();
  if (!s) return null;
  const i = PROJECT_STAGES.findIndex((st) => st.key === s);
  if (i >= 0) return i;
  if (["em_producao", "desenvolvimento", "em andamento"].includes(s)) return 2;
  if (["revisao", "review"].includes(s)) return 3;
  if (["live", "concluido", "entregue", "published"].includes(s)) return LIVE_STAGE;
  return null;
}

/** Campos a gravar em `projects` para colocar o projeto numa etapa. */
export function stageUpdate(stage: number): { manual_progress: number; status: ProjectStageKey } {
  const i = Math.max(0, Math.min(LIVE_STAGE, Math.round(stage)));
  return { manual_progress: Math.min(i, LIVE_STAGE - 1) * 25, status: PROJECT_STAGES[i]!.key };
}

export const stageLabel = (stage: number) => PROJECT_STAGES[Math.max(0, Math.min(LIVE_STAGE, stage))]!.label;
