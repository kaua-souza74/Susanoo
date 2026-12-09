export const TASK_STATUSES = new Set(["todo", "doing", "review", "done"]);
export const TIMELINE_STATUSES = new Set(["upcoming", "current", "completed"]);

export const WORK_ITEM_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isWorkItemUuid(value) {
  return typeof value === "string" && WORK_ITEM_UUID_RE.test(value);
}

export function validateTaskCreate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Payload inválido.";
  if (Object.keys(body).some((key) => !["title", "assignee", "project_id"].includes(key))) return "Campo não permitido.";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  if (!title || title.length > 255) return "O título deve ter entre 1 e 255 caracteres.";
  if (body.assignee !== undefined && body.assignee !== null && (typeof body.assignee !== "string" || body.assignee.length > 255)) return "Responsável inválido.";
  if (body.project_id !== undefined && body.project_id !== null && !isWorkItemUuid(body.project_id)) return "Projeto inválido.";
  return null;
}

export function validateTaskPatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Payload inválido.";
  if (Object.keys(body).some((key) => key !== "status")) return "Somente o status pode ser alterado por esta operação.";
  if (!TASK_STATUSES.has(body.status)) return "Status de tarefa inválido.";
  return null;
}

export function validateTimelineCreate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Payload inválido.";
  if (Object.keys(body).some((key) => !["project_id", "title", "description", "date", "status", "photo_url", "order_index"].includes(key))) return "Campo não permitido.";
  if (!isWorkItemUuid(body.project_id)) return "Projeto inválido.";
  if (typeof body.title !== "string" || !body.title.trim() || body.title.trim().length > 255) return "O título deve ter entre 1 e 255 caracteres.";
  if (body.description !== undefined && body.description !== null && (typeof body.description !== "string" || body.description.length > 10000)) return "Descrição inválida.";
  if (body.date !== undefined && body.date !== null && (typeof body.date !== "string" || body.date.length > 100)) return "Data inválida.";
  if (body.status !== undefined && !TIMELINE_STATUSES.has(body.status)) return "Status de etapa inválido.";
  if (body.photo_url !== undefined && body.photo_url !== null && (typeof body.photo_url !== "string" || body.photo_url.length > 2048)) return "URL da imagem inválida.";
  if (body.order_index !== undefined && (!Number.isInteger(body.order_index) || body.order_index < 0 || body.order_index > 1000000)) return "Ordem inválida.";
  return null;
}

export function validateTimelinePatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Payload inválido.";
  const keys = Object.keys(body);
  const allowed = new Set(["title", "description", "date", "status", "photo_url", "order_index"]);
  if (keys.length === 0 || keys.some((key) => !allowed.has(key))) return "Campos de atualização inválidos.";
  return validateTimelineCreate({
    project_id: "00000000-0000-0000-0000-000000000000",
    title: body.title ?? "Etapa",
    ...body,
  });
}
