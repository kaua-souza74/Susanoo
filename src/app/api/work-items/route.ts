import { getAdminServiceClient } from "@/lib/admin/server";
import { functionalUserClient, developmentFailure, DevelopmentRequestError } from "@/lib/development/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const { client, user } = await functionalUserClient(request);
    const search = new URL(request.url).searchParams;
    const ids = [...new Set((search.get("projectIds") ?? "").split(","))];
    const mode = search.get("mode");
    if (!ids.length || ids.length > 100 || ids.some(id => !UUID.test(id)) || !["progress", "details"].includes(mode ?? "")) throw new DevelopmentRequestError("Consulta de projetos inválida.", 400);
    const { data: projects, error } = await client.from("projects").select("id,client_id,developer_id").in("id", ids);
    if (error) throw new DevelopmentRequestError("Não foi possível validar o acesso aos projetos.", 503);
    if (projects?.length !== ids.length || projects.some(p => p.client_id !== user.id && p.developer_id !== user.id)) throw new DevelopmentRequestError("Sem acesso aos itens deste projeto.", 403);
    // This projection authorizes direct membership independently of whether the
    // database RLS cutover has happened. No service client exists before this check.
    const service = getAdminServiceClient();
    const [tasks, steps] = await Promise.all([
      service.from("tasks").select(mode === "progress" ? "id,project_id,status" : "id,project_id,title,description,status,created_at,assignee").in("project_id", ids).order("created_at", { ascending: false }),
      mode === "details" ? service.from("timeline_steps").select("id,project_id,title,description,date,status,order_index,created_at,photo_url").in("project_id", ids).order("order_index", { ascending: true }) : { data: [], error: null },
    ]);
    if (tasks.error || steps.error) throw new DevelopmentRequestError("Não foi possível carregar tarefas e etapas.", 503);
    return Response.json({ tasks: tasks.data ?? [], timeline_steps: steps.data ?? [] }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return developmentFailure(error); }
}
