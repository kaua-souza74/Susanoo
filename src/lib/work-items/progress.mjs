export const COMPLETED_TASK_STATUS = "done";

// Direct database Realtime stays closed until membership RLS is verified.
export const WORK_ITEMS_RLS_ENABLED =
  process.env.NEXT_PUBLIC_WORK_ITEMS_RLS_ENABLED === "true";
// Browser reads always use the authenticated membership API. The old flag now
// controls only direct database Realtime, which still requires the SQL cutover.
export const WORK_ITEMS_READ_ENABLED = true;

export async function loadProjectWorkItems(client, projectIds, mode = "details") {
  const ids = [...new Set(projectIds)];
  if (!ids.length) return { tasks: [], timeline_steps: [] };
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.access_token) throw new Error("Sua sessão expirou. Entre novamente.");
  const search = new URLSearchParams({ projectIds: ids.join(","), mode });
  const response = await fetch(`/api/work-items?${search}`, {
    headers: { Authorization: `Bearer ${data.session.access_token}` }, cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(result?.tasks) || !Array.isArray(result?.timeline_steps)) throw new Error("Não foi possível carregar os itens autorizados dos projetos.");
  if ([...result.tasks, ...result.timeline_steps].some(item => !ids.includes(item.project_id))) throw new Error("A resposta contém itens de outro projeto.");
  return result;
}

function uniqueTasks(tasks) {
  const unique = new Map();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (!task || typeof task.id !== "string" || !task.id) continue;
    if (!unique.has(task.id)) unique.set(task.id, task);
  }
  return [...unique.values()];
}

export function calculateTaskProgress(tasks) {
  const unique = uniqueTasks(tasks);
  const completedTasks = unique.filter(
    (task) => task.status === COMPLETED_TASK_STATUS,
  ).length;
  const totalTasks = unique.length;

  return {
    totalTasks,
    completedTasks,
    progressPercent: totalTasks === 0
      ? 0
      : Math.round((completedTasks / totalTasks) * 100),
    hasTasks: totalTasks > 0,
  };
}

export function calculateTaskProgressByProject(tasks) {
  const grouped = new Map();
  for (const task of Array.isArray(tasks) ? tasks : []) {
    if (typeof task?.project_id !== "string" || !task.project_id) continue;
    const projectTasks = grouped.get(task.project_id) ?? [];
    projectTasks.push(task);
    grouped.set(task.project_id, projectTasks);
  }

  return new Map(
    [...grouped.entries()].map(([projectId, projectTasks]) => [
      projectId,
      calculateTaskProgress(projectTasks),
    ]),
  );
}

export async function loadTaskProgress(client, projectIds) {
  const ids = [...new Set((projectIds ?? []).filter((id) => typeof id === "string" && id))];
  if (ids.length === 0) return new Map();

  return calculateTaskProgressByProject((await loadProjectWorkItems(client, ids, "progress")).tasks);
}

export function emptyTaskProgress() {
  return { totalTasks: 0, completedTasks: 0, progressPercent: 0, hasTasks: false };
}
