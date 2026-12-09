import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { calculateTaskProgressByProject, emptyTaskProgress } from "@/lib/work-items/progress.mjs";

const ALLOWED_CREATE_FIELDS = new Set([
  "name",
  "client_id",
  "developer_id",
  "domain_url",
  "deploy_url",
  "product_type",
  "show_in_gallery",
]);

function isMissingOptionalPreviewRelation(error: { code?: string; message?: string; details?: string | null } | null) {
  if (!error || !["42P01", "PGRST205"].includes(error.code ?? "")) return false;
  return /p0c85_project_previews/i.test(`${error.message ?? ""} ${error.details ?? ""}`);
}

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: projects, error } = await supabase
      .from("projects")
      .select(`
        id,
        name,
        client_id,
        developer_id,
        status,
        domain_url,
        created_at,
        is_pinned,
        deploy_url,
        deploy_status,
        last_deploy,
        environment,
        manual_progress,
        cover_url,
        show_in_gallery,
        description,
        timeline_requested,
        video_url,
        product_type,
        profiles!projects_client_id_fkey (
          name,
          email
        )
      `)
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Erro ao listar projetos" }, { status: 500 });
    }

    const projectIds = (projects ?? []).map((project) => project.id);
    const { data: taskRows, error: taskError } = projectIds.length > 0
      ? await supabase.from("tasks").select("id,project_id,status").in("project_id", projectIds)
      : { data: [], error: null };
    if (taskError) {
      return NextResponse.json({ error: "Erro ao calcular o progresso dos projetos" }, { status: 500 });
    }
    const progressByProject = calculateTaskProgressByProject(taskRows ?? []);
    // Quantas etapas de cronograma cada projeto já tem (para saber quem ainda aguarda cronograma).
    const { data: stepRows } = projectIds.length > 0
      ? await supabase.from("timeline_steps").select("project_id").in("project_id", projectIds)
      : { data: [] as { project_id: string }[] };
    const stepsByProject = new Map<string, number>();
    for (const row of stepRows ?? []) stepsByProject.set(row.project_id, (stepsByProject.get(row.project_id) ?? 0) + 1);
    const projectsWithProgress = (projects ?? []).map((project) => ({
      ...project,
      task_progress: progressByProject.get(project.id) ?? emptyTaskProgress(),
      timeline_steps_count: stepsByProject.get(project.id) ?? 0,
    }));

    const { data: previewRows, error: previewError } = await supabase
      .from("p0c85_project_previews").select("project_id,preview_url");
    if (previewError && !isMissingOptionalPreviewRelation(previewError)) {
      return NextResponse.json({ error: "Erro ao listar previews administrativos" }, { status: 500 });
    }
    const previewByProject = new Map((previewRows ?? []).map((row) => [row.project_id, row.preview_url]));

    return NextResponse.json({ projects: projectsWithProgress.map((project) => ({
      ...project, preview_url: previewByProject.get(project.id) ?? null,
    })) }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload JSON inválido" }, { status: 400 });
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Corpo da requisição inválido" }, { status: 400 });
  }

  // 1. Rejeitar campos desconhecidos
  for (const key of Object.keys(body)) {
    if (!ALLOWED_CREATE_FIELDS.has(key)) {
      return NextResponse.json(
        { error: `Campo não permitido na criação: ${key}` },
        { status: 400 }
      );
    }
  }

  // 2. Validação estrita de campos obrigatórios
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 255) {
    return NextResponse.json({ error: "O nome do projeto é obrigatório (máx 255 caracteres)" }, { status: 400 });
  }

  const clientId = typeof body.client_id === "string" ? body.client_id.trim() : "";
  if (!isValidUUID(clientId)) {
    return NextResponse.json({ error: "Identificador de cliente (client_id) inválido ou ausente" }, { status: 400 });
  }

  // 3. Validação de campos opcionais
  let developerId: string | null = null;
  if (body.developer_id !== undefined && body.developer_id !== null) {
    if (typeof body.developer_id !== "string" || !isValidUUID(body.developer_id)) {
      return NextResponse.json({ error: "Identificador de desenvolvedor (developer_id) inválido" }, { status: 400 });
    }
    developerId = body.developer_id;
  }

  const domainUrl = typeof body.domain_url === "string" ? body.domain_url.trim().slice(0, 255) : null;
  const deployUrl = typeof body.deploy_url === "string" && body.deploy_url.trim()
    ? body.deploy_url.trim().slice(0, 255)
    : "susanoo-waiting.host";
  const productType = typeof body.product_type === "string" ? body.product_type.trim().slice(0, 50) : "ready_made";
  if (body.show_in_gallery === true) {
    return NextResponse.json({ error: "Projetos novos não são publicados na vitrine durante a criação" }, { status: 400 });
  }
  if (body.show_in_gallery !== undefined && typeof body.show_in_gallery !== "boolean") {
    return NextResponse.json({ error: "show_in_gallery deve ser booleano" }, { status: 400 });
  }

  const sanitizedProject = {
    name,
    client_id: clientId,
    developer_id: developerId,
    domain_url: domainUrl,
    deploy_url: deployUrl,
    deploy_status: "idle",
    status: "em_desenvolvimento",
    manual_progress: 0,
    show_in_gallery: false,
    product_type: productType,
  };

  try {
    const supabase = getAdminServiceClient();
    const requiredProfileIds = developerId ? [clientId, developerId] : [clientId];
    const { data: linkedProfiles, error: profileError } = await supabase
      .from("profiles")
      .select("id,role")
      .in("id", requiredProfileIds);
    if (profileError) {
      return NextResponse.json({ error: "Não foi possível validar cliente e desenvolvedor" }, { status: 500 });
    }
    const clientProfile = (linkedProfiles ?? []).find((profile) => profile.id === clientId);
    if (clientProfile?.role !== "client") {
      return NextResponse.json({ error: "client_id precisa corresponder a um perfil com papel client" }, { status: 400 });
    }
    if (developerId) {
      const developerProfile = (linkedProfiles ?? []).find((profile) => profile.id === developerId);
      if (developerProfile?.role !== "developer") {
        return NextResponse.json({ error: "developer_id precisa corresponder a um perfil desenvolvedor" }, { status: 400 });
      }
    }
    const { data: created, error } = await supabase
      .from("projects")
      .insert([sanitizedProject])
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: "Erro ao criar projeto administrativo" }, { status: 500 });
    }

    return NextResponse.json({ project: created }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Erro interno ao gravar projeto" }, { status: 500 });
  }
}
