import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import {
  validateTaskCreate,
  validateTaskPatch,
  validateTimelineCreate,
  validateTimelinePatch,
} from "@/lib/work-items/admin-validation.mjs";

type WorkItemKind = "tasks" | "timeline_steps";
const TABLES: Record<WorkItemKind, "tasks" | "timeline_steps"> = {
  tasks: "tasks",
  timeline_steps: "timeline_steps",
};

function jsonError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

async function authorize(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  return !auth.authorized || auth.response ? auth.response ?? jsonError("Acesso negado.", 403) : null;
}

function parseKind(value: string | null): WorkItemKind | null {
  return value === "tasks" || value === "timeline_steps" ? value : null;
}

export async function GET(request: NextRequest) {
  const denied = await authorize(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const kind = parseKind(url.searchParams.get("kind"));
  if (!kind) return jsonError("Tipo de item inválido.", 400);

  try {
    const supabase = getAdminServiceClient();
    if (kind === "tasks") {
      const projectId = url.searchParams.get("projectId");
      if (projectId && !isValidUUID(projectId)) return jsonError("Projeto inválido.", 400);
      let query = supabase.from(TABLES.tasks)
        .select("*,projects:projects!tasks_project_id_fkey(id,name,client_id,profiles!projects_client_id_fkey(name,email))");
      if (projectId) query = query.eq("project_id", projectId);
      const { data, error } = await query.order("created_at", { ascending: false });
      if (error) return jsonError("Não foi possível carregar as tarefas.", 500);
      return NextResponse.json({ items: data ?? [] });
    }

    const projectId = url.searchParams.get("projectId");
    if (!isValidUUID(projectId)) return jsonError("Projeto inválido.", 400);
    const { data: project, error: projectError } = await supabase
      .from("projects").select("id").eq("id", projectId).maybeSingle();
    if (projectError) return jsonError("Não foi possível validar o projeto.", 500);
    if (!project) return jsonError("Projeto não encontrado.", 404);

    const { data, error } = await supabase
      .from(TABLES.timeline_steps)
      .select("*")
      .eq("project_id", projectId)
      .order("order_index", { ascending: true });
    if (error) return jsonError("Não foi possível carregar as etapas.", 500);
    return NextResponse.json({ items: data ?? [] });
  } catch {
    return jsonError("Erro interno ao processar itens do projeto.", 500);
  }
}

export async function POST(request: NextRequest) {
  const denied = await authorize(request);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("Payload JSON inválido.", 400);
  }
  const kind = parseKind(typeof body?.kind === "string" ? body.kind : null);
  if (!kind) return jsonError("Tipo de item inválido.", 400);
  const payload = { ...body };
  delete payload.kind;
  const validationError = kind === "tasks" ? validateTaskCreate(payload) : validateTimelineCreate(payload);
  if (validationError) return jsonError(validationError, 400);

  try {
    const supabase = getAdminServiceClient();
    const projectId = payload.project_id;
    if (typeof projectId === "string") {
      const { data: project, error: projectError } = await supabase
        .from("projects").select("id").eq("id", projectId).maybeSingle();
      if (projectError) return jsonError("Não foi possível validar o projeto.", 500);
      if (!project) return jsonError("Projeto não encontrado.", 404);
    }

    const inserted = kind === "tasks"
      ? await supabase.from("tasks").insert({
          title: (payload.title as string).trim(),
          status: "todo",
          assignee: typeof payload.assignee === "string" ? payload.assignee : null,
          project_id: typeof payload.project_id === "string" ? payload.project_id : null,
        }).select("*").single()
      : await supabase.from("timeline_steps").insert({
          project_id: payload.project_id as string,
          title: (payload.title as string).trim(),
          description: typeof payload.description === "string" ? payload.description : null,
          date: typeof payload.date === "string" ? payload.date : "A definir",
          status: typeof payload.status === "string" ? payload.status : "upcoming",
          photo_url: typeof payload.photo_url === "string" ? payload.photo_url : "",
          order_index: typeof payload.order_index === "number" ? payload.order_index : 0,
        }).select("*").single();
    const { data, error } = inserted;
    if (error) return jsonError("Não foi possível criar o item.", 500);
    return NextResponse.json({ item: data }, { status: 201 });
  } catch {
    return jsonError("Erro interno ao criar o item.", 500);
  }
}

export async function PATCH(request: NextRequest) {
  const denied = await authorize(request);
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("Payload JSON inválido.", 400);
  }
  const kind = parseKind(typeof body?.kind === "string" ? body.kind : null);
  const id = typeof body?.id === "string" ? body.id : null;
  if (!kind || !isValidUUID(id)) return jsonError("Identificador de item inválido.", 400);
  const changes = body.changes;
  const validationError = kind === "tasks"
    ? validateTaskPatch(changes)
    : validateTimelinePatch(changes);
  if (validationError) return jsonError(validationError, 400);

  try {
    const supabase = getAdminServiceClient();
    const { data: existing, error: lookupError } = await supabase
      .from(TABLES[kind]).select("id,project_id").eq("id", id).maybeSingle();
    if (lookupError) return jsonError("Não foi possível validar o item.", 500);
    if (!existing) return jsonError("Item não encontrado.", 404);

    const safeChanges = changes as Record<string, string | number | null>;
    const { data, error } = await supabase
      .from(TABLES[kind]).update(safeChanges).eq("id", id).select("*").single();
    if (error) return jsonError("Não foi possível atualizar o item.", 500);
    return NextResponse.json({ item: data });
  } catch {
    return jsonError("Erro interno ao atualizar o item.", 500);
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await authorize(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const kind = parseKind(url.searchParams.get("kind"));
  const id = url.searchParams.get("id");
  if (!kind || !isValidUUID(id)) return jsonError("Identificador de item inválido.", 400);

  try {
    const supabase = getAdminServiceClient();
    const { data: existing, error: lookupError } = await supabase
      .from(TABLES[kind]).select("id,project_id").eq("id", id).maybeSingle();
    if (lookupError) return jsonError("Não foi possível validar o item.", 500);
    if (!existing) return jsonError("Item não encontrado.", 404);

    const { error } = await supabase.from(TABLES[kind]).delete().eq("id", id);
    if (error) return jsonError("Não foi possível remover o item.", 500);
    return NextResponse.json({ deleted: true });
  } catch {
    return jsonError("Erro interno ao remover o item.", 500);
  }
}
