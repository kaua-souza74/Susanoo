import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

const NOTIFICATION_COLUMNS = "id, title, content, type, read, user_id, created_at";
const ALLOWED_NOTIFICATION_TYPES = new Set(["info", "success", "warning", "error"]);
const ALLOWED_CREATE_FIELDS = new Set(["title", "content", "type"]);

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function hasSameOrigin(request: NextRequest) {
  return isSameOriginRequest(request);
}

async function parseObject(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" && !Array.isArray(body)
      ? body as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? json({ error: "Acesso negado" }, 403);

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("notifications")
      .select(NOTIFICATION_COLUMNS)
      .order("created_at", { ascending: false });

    if (error) return json({ error: "Erro ao listar notificações" }, 500);
    return json({ notifications: data ?? [] });
  } catch {
    return json({ error: "Erro interno no servidor" }, 500);
  }
}

export async function POST(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? json({ error: "Acesso negado" }, 403);
  if (!hasSameOrigin(request)) return json({ error: "Origem não autorizada" }, 403);

  const body = await parseObject(request);
  if (!body) return json({ error: "Payload JSON inválido" }, 400);

  for (const key of Object.keys(body)) {
    if (!ALLOWED_CREATE_FIELDS.has(key)) {
      return json({ error: `Campo não permitido: ${key}` }, 400);
    }
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const content = typeof body.content === "string" ? body.content.trim() : "";
  const type = body.type === undefined ? "info" : body.type;

  if (!title || title.length > 255) {
    return json({ error: "Título obrigatório (máximo 255 caracteres)" }, 400);
  }
  if (!content || content.length > 10000) {
    return json({ error: "Conteúdo obrigatório (máximo 10000 caracteres)" }, 400);
  }
  if (typeof type !== "string" || !ALLOWED_NOTIFICATION_TYPES.has(type)) {
    return json({ error: "Tipo de notificação inválido" }, 400);
  }

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("notifications")
      .insert([{ title, content, type, read: false, user_id: null }])
      .select(NOTIFICATION_COLUMNS)
      .single();

    if (error || !data) return json({ error: "Erro ao criar notificação" }, 500);
    return json({ notification: data }, 201);
  } catch {
    return json({ error: "Erro interno no servidor" }, 500);
  }
}
