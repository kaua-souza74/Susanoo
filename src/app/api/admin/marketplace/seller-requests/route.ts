import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

const headers = { "Cache-Control": "private, no-store" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers });

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response ?? json({ error: "Acesso negado" }, 403);
  try {
    const service = getAdminServiceClient();
    const { data, error } = await service.from("marketplace_seller_requests")
      .select("user_id,chat_id,status,requested_at").eq("status", "pending").order("requested_at").limit(100);
    if (error) return json({ error: "Pedidos de autorização indisponíveis. O contrato de banco ainda precisa ser validado e instalado." }, 503);
    if (!data?.length) return json({ requests: [] });
    const profiles = await service.from("profiles").select("id,name").in("id", data.map(row => row.user_id));
    if (profiles.error) return json({ error: "Não foi possível consultar os solicitantes." }, 503);
    return json({ requests: data.map(row => ({ ...row, name: profiles.data?.find(p => p.id === row.user_id)?.name ?? "Desenvolvedor" })) });
  } catch { return json({ error: "Não foi possível carregar os pedidos." }, 503); }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || !auth.userId) return auth.response ?? json({ error: "Acesso negado" }, 403);
  if (!isSameOriginRequest(request)) return json({ error: "Origem inválida" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some(key => !["user_id", "action", "feedback"].includes(key))
    || !isValidUUID(body.user_id) || !["approve", "needs_update"].includes(body.action)
    || (body.feedback !== undefined && (typeof body.feedback !== "string" || body.feedback.length > 1000))
    || (body.action === "needs_update" && !body.feedback?.trim())) return json({ error: "Revisão inválida" }, 400);
  try {
    const { error } = await getAdminServiceClient().rpc("review_marketplace_seller_request", {
      p_user: body.user_id, p_actor: auth.userId, p_action: body.action, p_feedback: body.feedback?.trim() ?? null,
    });
    if (error) return json({ error: "Revisão não confirmada. Atualize a fila e verifique a disponibilidade do contrato de banco." }, error.code === "22023" ? 409 : 503);
    return json({ reviewed: true });
  } catch { return json({ error: "Não foi possível revisar o pedido." }, 503); }
}
