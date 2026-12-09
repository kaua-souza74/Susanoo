import { NextRequest, NextResponse } from "next/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

type RouteContext = { params: Promise<{ id: string }> };
const NOTIFICATION_COLUMNS = "id, title, content, type, read, user_id, created_at";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function hasSameOrigin(request: NextRequest) {
  return isSameOriginRequest(request);
}

async function getAuthorizedId(request: NextRequest, context: RouteContext) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return { response: auth.response ?? json({ error: "Acesso negado" }, 403) };
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) return { response: json({ error: "UUID inválido" }, 400) };
  return { id };
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const authorized = await getAuthorizedId(request, context);
  if (authorized.response) return authorized.response;
  if (!hasSameOrigin(request)) return json({ error: "Origem não autorizada" }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Payload JSON inválido" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ error: "Corpo da requisição inválido" }, 400);
  }

  const fields = Object.keys(body);
  const payload = body as Record<string, unknown>;
  if (fields.length !== 1 || fields[0] !== "read" || payload.read !== true) {
    return json({ error: "PATCH permite somente read: true" }, 400);
  }

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("notifications")
      .update({ read: true })
      .eq("id", authorized.id)
      .select(NOTIFICATION_COLUMNS)
      .maybeSingle();

    if (error) return json({ error: "Erro ao atualizar notificação" }, 500);
    if (!data) return json({ error: "Notificação não encontrada" }, 404);
    return json({ notification: data });
  } catch {
    return json({ error: "Erro interno no servidor" }, 500);
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const authorized = await getAuthorizedId(request, context);
  if (authorized.response) return authorized.response;
  if (!hasSameOrigin(request)) return json({ error: "Origem não autorizada" }, 403);

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", authorized.id)
      .select("id")
      .maybeSingle();

    if (error) return json({ error: "Erro ao remover notificação" }, 500);
    if (!data) return json({ error: "Notificação não encontrada" }, 404);
    return json({ deleted: true });
  } catch {
    return json({ error: "Erro interno no servidor" }, 500);
  }
}
