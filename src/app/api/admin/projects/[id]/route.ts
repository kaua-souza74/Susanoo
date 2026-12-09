import { stageFromStatus, stageUpdate } from "@/lib/project-stage";
import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

const ALLOWED_PATCH_FIELDS = new Set([
  "name",
  "description",
  "status",
  "domain_url",
  "deploy_url",
  "preview_url",
  "deploy_status",
  "cover_url",
  "show_in_gallery",
  "timeline_requested",
  "video_url",
  "product_type",
  "developer_id",
]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Identificador de projeto inválido (UUID requerido)" }, { status: 400 });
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

  const keys = Object.keys(body);
  if (keys.length === 0) {
    return NextResponse.json({ error: "Nenhum campo fornecido para atualização" }, { status: 400 });
  }

  // 1. Validar allowlist e rejeitar campos desconhecidos
  for (const key of keys) {
    if (!ALLOWED_PATCH_FIELDS.has(key)) {
      return NextResponse.json(
        { error: `Campo não permitido para atualização administrativa: ${key}` },
        { status: 400 }
      );
    }
  }

  // 2. Sanitização e validação de tipos permitidos
  const sanitizedUpdates: Record<string, unknown> = {};
  let previewUrlUpdate: string | null | undefined;

  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim() || body.name.length > 255) {
      return NextResponse.json({ error: "Campo 'name' inválido" }, { status: 400 });
    }
    sanitizedUpdates.name = body.name.trim();
  }

  if ("description" in body) {
    if (body.description !== null && typeof body.description !== "string") {
      return NextResponse.json({ error: "Campo 'description' inválido" }, { status: 400 });
    }
    sanitizedUpdates.description = body.description === null ? null : (body.description as string).trim();
  }

  if ("status" in body) {
    if (typeof body.status !== "string" || body.status.length > 50) {
      return NextResponse.json({ error: "Campo 'status' inválido" }, { status: 400 });
    }
    const stage = stageFromStatus(body.status);
    if (stage === null) {
      return NextResponse.json({ error: "Status desconhecido. Use uma das etapas do projeto." }, { status: 400 });
    }
    Object.assign(sanitizedUpdates, stageUpdate(stage));
  }

  if ("domain_url" in body) {
    if (body.domain_url !== null && typeof body.domain_url !== "string") {
      return NextResponse.json({ error: "Campo 'domain_url' inválido" }, { status: 400 });
    }
    sanitizedUpdates.domain_url = body.domain_url === null ? null : (body.domain_url as string).trim().slice(0, 255);
  }

  if ("deploy_url" in body) {
    if (body.deploy_url !== null && typeof body.deploy_url !== "string") {
      return NextResponse.json({ error: "Campo 'deploy_url' inválido" }, { status: 400 });
    }
    sanitizedUpdates.deploy_url = body.deploy_url === null ? null : (body.deploy_url as string).trim().slice(0, 255);
  }

  if ("preview_url" in body) {
    if (body.preview_url !== null && typeof body.preview_url !== "string") {
      return NextResponse.json({ error: "Campo 'preview_url' inválido" }, { status: 400 });
    }
    const previewUrl = body.preview_url === null ? null : (body.preview_url as string).trim();
    if (previewUrl !== null) {
      try {
        const parsed = new URL(previewUrl);
        if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".vercel.app")) throw new Error("invalid host");
      } catch {
        return NextResponse.json({ error: "A URL de preview deve ser HTTPS e hospedada em vercel.app" }, { status: 400 });
      }
    }
    previewUrlUpdate = previewUrl;
  }

  if ("deploy_status" in body) {
    if (typeof body.deploy_status !== "string" || body.deploy_status.length > 50) {
      return NextResponse.json({ error: "Campo 'deploy_status' inválido" }, { status: 400 });
    }
    sanitizedUpdates.deploy_status = body.deploy_status.trim();
  }

  if ("cover_url" in body) {
    if (body.cover_url !== null && typeof body.cover_url !== "string") {
      return NextResponse.json({ error: "Campo 'cover_url' inválido" }, { status: 400 });
    }
    sanitizedUpdates.cover_url = body.cover_url === null ? null : (body.cover_url as string).trim();
  }

  if ("show_in_gallery" in body) {
    if (typeof body.show_in_gallery !== "boolean") {
      return NextResponse.json({ error: "Campo 'show_in_gallery' deve ser booleano" }, { status: 400 });
    }
    sanitizedUpdates.show_in_gallery = body.show_in_gallery;
  }

  if ("timeline_requested" in body) {
    if (typeof body.timeline_requested !== "boolean") {
      return NextResponse.json({ error: "Campo 'timeline_requested' deve ser booleano" }, { status: 400 });
    }
    sanitizedUpdates.timeline_requested = body.timeline_requested;
  }

  if ("video_url" in body) {
    if (body.video_url !== null && typeof body.video_url !== "string") {
      return NextResponse.json({ error: "Campo 'video_url' inválido" }, { status: 400 });
    }
    sanitizedUpdates.video_url = body.video_url === null ? null : (body.video_url as string).trim();
  }

  if ("product_type" in body) {
    if (typeof body.product_type !== "string" || body.product_type.length > 50) {
      return NextResponse.json({ error: "Campo 'product_type' inválido" }, { status: 400 });
    }
    sanitizedUpdates.product_type = body.product_type.trim();
  }

  if ("developer_id" in body) {
    if (body.developer_id !== null && (!isValidUUID(body.developer_id as string))) {
      return NextResponse.json({ error: "Campo 'developer_id' deve ser um UUID válido ou null" }, { status: 400 });
    }
    sanitizedUpdates.developer_id = body.developer_id;
  }

  try {
    const supabase = getAdminServiceClient();
    if (typeof sanitizedUpdates.developer_id === "string") {
      const { data: developer, error: developerError } = await supabase.from("profiles").select("id,role").eq("id", sanitizedUpdates.developer_id).maybeSingle();
      if (developerError) return NextResponse.json({ error: "Não foi possível validar o desenvolvedor" }, { status: 503 });
      if (developer?.role !== "developer") return NextResponse.json({ error: "Selecione um perfil de desenvolvedor válido" }, { status: 400 });
    }
    let updated = null;
    if (Object.keys(sanitizedUpdates).length) {
      const { data, error } = await supabase.from("projects")
        .update(sanitizedUpdates).eq("id", id).select().single();
      if (error) return NextResponse.json({ error: "Erro ao atualizar projeto" }, { status: 500 });
      updated = data;
    } else {
      const { data, error } = await supabase.from("projects").select().eq("id", id).single();
      if (error) return NextResponse.json({ error: "Projeto não encontrado" }, { status: 404 });
      updated = data;
    }
    if ("preview_url" in body) {
      if (previewUrlUpdate === null) {
        const { error } = await supabase.from("p0c85_project_previews").delete().eq("project_id", id);
        if (error) return NextResponse.json({ error: "Erro ao remover preview administrativo" }, { status: 500 });
      } else {
        const { error } = await supabase.from("p0c85_project_previews").upsert({
          project_id: id, preview_url: previewUrlUpdate, updated_at: new Date().toISOString(),
        }, { onConflict: "project_id" });
        if (error) return NextResponse.json({ error: "Erro ao salvar preview administrativo" }, { status: 500 });
      }
    }

    return NextResponse.json({ project: { ...updated, preview_url: previewUrlUpdate } }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) {
    return NextResponse.json({ error: "Identificador de projeto inválido (UUID requerido)" }, { status: 400 });
  }

  try {
    const supabase = getAdminServiceClient();
    const { error } = await supabase.from("projects").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: "Erro ao excluir projeto" }, { status: 500 });
    }

    return NextResponse.json({ success: true, deletedId: id }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
