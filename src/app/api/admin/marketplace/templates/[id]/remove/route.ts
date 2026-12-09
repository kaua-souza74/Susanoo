import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

const HEADERS = { "Cache-Control": "no-store, max-age=0" };
type RouteContext = { params: Promise<{ id: string }> };

/**
 * Remove um site aprovado do Marketplace (remoção reversível: status "removed").
 * O motivo é obrigatório e chega ao desenvolvedor como notificação e aviso no painel.
 */
export async function POST(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: HEADERS });
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: HEADERS });

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Site inválido" }, { status: 400, headers: HEADERS });

  const body = await request.json().catch(() => null) as { reason?: unknown } | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 1000) {
    return NextResponse.json({ error: "Escreva o motivo da remoção (entre 10 e 1000 caracteres)." }, { status: 400, headers: HEADERS });
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: updated, error } = await supabase
      .from("marketplace_templates")
      .update({ status: "removed", updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "approved")
      .select("id,name,dev_id,status")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível remover o site." }, { status: 500, headers: HEADERS });
    if (!updated) return NextResponse.json({ error: "Este site não está mais publicado." }, { status: 409, headers: HEADERS });

    const { error: notifyError } = await supabase.from("notifications").insert({
      user_id: updated.dev_id,
      type: "error",
      title: `Site removido do Marketplace: ${updated.name}`,
      content: reason,
    });

    return NextResponse.json({ template: { id: updated.id, status: updated.status }, notified: !notifyError }, { status: 200, headers: HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: HEADERS });
  }
}
