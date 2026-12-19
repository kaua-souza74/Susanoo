import { isProjectCancelled, stageUpdate } from "@/lib/project-stage";
import { getAdminServiceClient } from "@/lib/admin/server";
import { functionalUserClient, developmentFailure, DevelopmentRequestError } from "@/lib/development/server";
import { validateTaskCreate, validateTaskPatch, validateTimelineCreate, validateTimelinePatch } from "@/lib/work-items/admin-validation.mjs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIONS = new Set(["stage", "task.create", "task.update", "task.delete", "step.create", "step.update", "step.delete"]);

/**
 * Edição do andamento pelo desenvolvedor responsável pelo projeto.
 * O cliente só lê; quem escreve é o servidor, depois de confirmar que a conta é o developer_id do projeto.
 */
export async function POST(request: Request) {
  try {
    const { client, user } = await functionalUserClient(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const action = typeof body?.action === "string" ? body.action : "";
    const projectId = body?.project_id;
    if (!ACTIONS.has(action) || typeof projectId !== "string" || !UUID.test(projectId)) throw new DevelopmentRequestError("Operação inválida.", 400);

    // Lido com o cliente do próprio usuário: o RLS já garante que ele é membro do projeto.
    const { data: project } = await client.from("projects").select("id, developer_id, status").eq("id", projectId).maybeSingle();
    if (!project) throw new DevelopmentRequestError("Projeto não encontrado.", 404);
    if (project.developer_id !== user.id) throw new DevelopmentRequestError("Só o desenvolvedor do projeto pode alterar o andamento.", 403);
    if (isProjectCancelled(project)) throw new DevelopmentRequestError("Este projeto foi cancelado porque a compra foi estornada.", 409);

    const service = getAdminServiceClient();
    const itemId = typeof body?.id === "string" && UUID.test(body.id) ? body.id : null;
    const data = (body?.data && typeof body.data === "object" ? body.data : {}) as Record<string, unknown>;

    if (action === "stage") {
      const stage = Number(body?.stage);
      if (!Number.isInteger(stage) || stage < 0 || stage > 4) throw new DevelopmentRequestError("Etapa inválida.", 400);
      const { error } = await service.from("projects").update(stageUpdate(stage)).eq("id", projectId);
      if (error) throw new Error(error.message);
      return Response.json({ ok: true, ...stageUpdate(stage) });
    }

    const table = action.startsWith("task.") ? "tasks" : "timeline_steps";
    if (action.endsWith(".update") || action.endsWith(".delete")) {
      if (!itemId) throw new DevelopmentRequestError("Item inválido.", 400);
      const { data: item } = await service.from(table).select("id").eq("id", itemId).eq("project_id", projectId).maybeSingle();
      if (!item) throw new DevelopmentRequestError("Item não encontrado neste projeto.", 404);
    }

    if (action === "task.create") {
      const err = validateTaskCreate({ title: data.title, project_id: projectId });
      if (err) throw new DevelopmentRequestError(err, 400);
      const { data: row, error } = await service.from("tasks").insert({ title: String(data.title).trim().slice(0, 200), status: "todo", project_id: projectId, assignee: null }).select("*").single();
      if (error) throw new Error(error.message);
      return Response.json({ item: row });
    }
    if (action === "task.update") {
      const err = validateTaskPatch({ status: data.status });
      if (err) throw new DevelopmentRequestError(err, 400);
      const { data: row, error } = await service.from("tasks").update({ status: data.status }).eq("id", itemId!).select("*").single();
      if (error) throw new Error(error.message);
      return Response.json({ item: row });
    }
    if (action === "step.create") {
      const payload = { project_id: projectId, title: data.title, description: data.description ?? "", date: data.date || "A definir", status: data.status ?? "upcoming", order_index: Number(data.order_index) || 0 };
      const err = validateTimelineCreate(payload);
      if (err) throw new DevelopmentRequestError(err, 400);
      const { data: row, error } = await service.from("timeline_steps").insert({ ...payload, title: String(payload.title).trim().slice(0, 160), photo_url: "" }).select("*").single();
      if (error) throw new Error(error.message);
      return Response.json({ item: row });
    }
    if (action === "step.update") {
      const changes = Object.fromEntries(Object.entries(data).filter(([k]) => ["title", "description", "date", "status", "order_index"].includes(k)));
      const err = validateTimelinePatch(changes);
      if (err) throw new DevelopmentRequestError(err, 400);
      const { data: row, error } = await service.from("timeline_steps").update(changes).eq("id", itemId!).select("*").single();
      if (error) throw new Error(error.message);
      return Response.json({ item: row });
    }
    // *.delete
    const { error } = await service.from(table).delete().eq("id", itemId!).eq("project_id", projectId);
    if (error) throw new Error(error.message);
    return Response.json({ ok: true });
  } catch (error) {
    return developmentFailure(error);
  }
}
