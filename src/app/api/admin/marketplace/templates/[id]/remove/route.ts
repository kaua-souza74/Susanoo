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
  if (!auth.authorized || !auth.userId || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: HEADERS });

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Site inválido" }, { status: 400, headers: HEADERS });

  const body = await request.json().catch(() => null) as { reason?: unknown } | null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
  if (reason.length < 10 || reason.length > 1000) {
    return NextResponse.json({ error: "Escreva o motivo da remoção (entre 10 e 1000 caracteres)." }, { status: 400, headers: HEADERS });
  }

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase.rpc("admin_remove_marketplace_template", {
      p_template_id: id,
      p_actor: auth.userId,
      p_reason: reason,
    });
    if (error) return NextResponse.json({ error: "Não foi possível remover o site e registrar a revisão." }, { status: error.code === "22023" ? 409 : 500, headers: HEADERS });
    const result = data as { status?: string; removed_project_count?: number; publishing_suspended?: boolean; review_required?: boolean } | null;
    if (!result || result.status !== "removed") return NextResponse.json({ error: "A remoção não foi confirmada." }, { status: 500, headers: HEADERS });
    return NextResponse.json({
      template: { id, status: result.status },
      removedProjectCount: result.removed_project_count ?? 0,
      publishingSuspended: result.publishing_suspended === true,
      reviewRequired: result.review_required === true,
    }, { status: 200, headers: HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: HEADERS });
  }
}
