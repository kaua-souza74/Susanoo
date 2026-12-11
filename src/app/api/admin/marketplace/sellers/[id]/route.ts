import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
type RouteContext = { params: Promise<{ id: string }> };

function rejectInvalidOrigin(request: NextRequest) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }
  return null;
}

async function getEligibleDeveloper(id: string) {
  const supabase = getAdminServiceClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id,role")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("profile_lookup_failed");
  return data?.role === "developer";
}

export async function GET(request: NextRequest, context: RouteContext) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Desenvolvedor inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  try {
    const service = getAdminServiceClient();
    const { data, error } = await service.from("marketplace_seller_authorizations")
      .select("user_id,active,granted_at,updated_at").eq("user_id", id).maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível consultar a autorização. Verifique a compatibilidade do schema." }, { status: 503, headers: PRIVATE_RESPONSE_HEADERS });
    const moderationResult = await service.from("marketplace_developer_moderation")
      .select("removed_project_count,publishing_suspended,review_required,reviewed_at,review_notes")
      .eq("user_id", id).maybeSingle();
    if (moderationResult.error) return NextResponse.json({ error: "Não foi possível consultar o estado de moderação." }, { status: 503, headers: PRIVATE_RESPONSE_HEADERS });
    return NextResponse.json({ authorized: data?.active === true, authorization: data ?? null, moderation: moderationResult.data ?? null }, { headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Não foi possível consultar a autorização." }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  const originError = rejectInvalidOrigin(request);
  if (originError) return originError;
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || !auth.userId) {
    return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Desenvolvedor inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });

  try {
    if (!(await getEligibleDeveloper(id))) {
      return NextResponse.json({ error: "O perfil selecionado não está marcado como desenvolvedor" }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
    }
    const supabase = getAdminServiceClient();
    const { data: moderation, error: moderationError } = await supabase.from("marketplace_developer_moderation")
      .select("publishing_suspended,review_required").eq("user_id", id).maybeSingle();
    if (moderationError) return NextResponse.json({ error: "Não foi possível validar a revisão de moderação." }, { status: 503, headers: PRIVATE_RESPONSE_HEADERS });
    if (moderation?.publishing_suspended) return NextResponse.json({ error: "Esta conta está suspensa para publicação. Resolva a revisão na fila de moderação antes de autorizar." }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
    const now = new Date().toISOString();
    const { error } = await supabase.from("marketplace_seller_authorizations").upsert({
      user_id: id,
      active: true,
      granted_by: auth.userId,
      granted_at: now,
      updated_by: auth.userId,
      updated_at: now,
    }, { onConflict: "user_id" });
    if (error) return NextResponse.json({ error: "Não foi possível autorizar o vendedor" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    return NextResponse.json({ authorized: true }, { status: 200, headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Não foi possível validar o perfil" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const originError = rejectInvalidOrigin(request);
  if (originError) return originError;
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || !auth.userId) {
    return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Desenvolvedor inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("marketplace_seller_authorizations")
      .update({ active: false, updated_by: auth.userId, updated_at: new Date().toISOString() })
      .eq("user_id", id)
      .eq("active", true)
      .select("user_id")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível revogar autorização" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    return NextResponse.json({ authorized: false, changed: Boolean(data) }, { status: 200, headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno ao revogar autorização" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}
