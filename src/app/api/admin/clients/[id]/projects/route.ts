import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { calculateTaskProgressByProject, emptyTaskProgress } from "@/lib/work-items/progress.mjs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Identificador de cliente inválido (UUID requerido)" }, { status: 400 });
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: projects, error } = await supabase
      .from("projects")
      .select("id, name, client_id, developer_id, status, domain_url, created_at, is_pinned, deploy_url, deploy_status, manual_progress, cover_url, show_in_gallery, description, timeline_requested, video_url, product_type")
      .eq("client_id", id)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Erro ao consultar projetos do cliente" }, { status: 500 });
    }

    const projectIds = (projects ?? []).map((project) => project.id);
    const { data: taskRows, error: taskError } = projectIds.length > 0
      ? await supabase.from("tasks").select("id,project_id,status").in("project_id", projectIds)
      : { data: [], error: null };
    if (taskError) {
      return NextResponse.json({ error: "Erro ao calcular o progresso dos projetos" }, { status: 500 });
    }
    const progressByProject = calculateTaskProgressByProject(taskRows ?? []);

    return NextResponse.json({ projects: (projects ?? []).map((project) => ({
      ...project,
      task_progress: progressByProject.get(project.id) ?? emptyTaskProgress(),
    })) }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
