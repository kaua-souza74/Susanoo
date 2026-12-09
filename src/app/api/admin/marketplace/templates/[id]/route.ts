import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Template inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }
  if (!body || typeof body !== "object" || !("status" in body) || (body.status !== "approved" && body.status !== "rejected") || Object.keys(body).length !== 1) {
    return NextResponse.json({ error: "Status de moderação inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: template, error: readError } = await supabase
      .from("marketplace_templates")
      .select("id,status")
      .eq("id", id)
      .maybeSingle();
    if (readError) return NextResponse.json({ error: "Não foi possível validar o template" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    if (!template) return NextResponse.json({ error: "Template não encontrado" }, { status: 404, headers: PRIVATE_RESPONSE_HEADERS });
    if (template.status !== "pending") return NextResponse.json({ error: "Template não está pendente" }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });

    const { data, error } = await supabase
      .from("marketplace_templates")
      .update({ status: body.status })
      .eq("id", id)
      .eq("status", "pending")
      .select("id,status")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível moderar o template" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    if (!data) return NextResponse.json({ error: "O template mudou durante a moderação" }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
    return NextResponse.json({ template: data }, { status: 200, headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}
