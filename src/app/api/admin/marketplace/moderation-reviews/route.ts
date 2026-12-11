import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";

const HEADERS = { "Cache-Control": "private, no-store, max-age=0" };
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized) return auth.response ?? json({ error: "Acesso negado" }, 403);
  try {
    const service = getAdminServiceClient();
    const { data, error } = await service.from("marketplace_developer_moderation")
      .select("user_id,removed_project_count,publishing_suspended,review_required,last_removal_at,reviewed_at,review_notes,updated_at")
      .or("review_required.eq.true,publishing_suspended.eq.true")
      .order("updated_at", { ascending: false }).limit(100);
    if (error) return json({ error: "Fila de revisão indisponível. Confira se a atualização do banco foi aplicada." }, 503);
    if (!data?.length) return json({ reviews: [] });

    const userIds = data.map(row => row.user_id);
    const [profiles, removals] = await Promise.all([
      service.from("profiles").select("id,name").in("id", userIds),
      service.from("marketplace_template_removals")
        .select("id,developer_id,template_id,template_name,reason,removed_at,removed_by")
        .in("developer_id", userIds).order("removed_at", { ascending: false }).limit(500),
    ]);
    if (profiles.error || removals.error) return json({ error: "Não foi possível carregar o histórico da fila." }, 503);
    return json({ reviews: data.map(row => ({
      ...row,
      name: profiles.data?.find(profile => profile.id === row.user_id)?.name ?? "Desenvolvedor",
      removals: removals.data?.filter(event => event.developer_id === row.user_id).slice(0, 10) ?? [],
    })) });
  } catch {
    return json({ error: "Não foi possível carregar a fila de revisão." }, 503);
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || !auth.userId) return auth.response ?? json({ error: "Acesso negado" }, 403);
  if (!isSameOriginRequest(request)) return json({ error: "Origem inválida" }, 403);
  let body: unknown;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido" }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Revisão inválida" }, 400);
  const input = body as Record<string, unknown>;
  const notes = typeof input.notes === "string" ? input.notes.trim() : "";
  const action = typeof input.action === "string" && ["restore", "keep_suspended"].includes(input.action)
    ? input.action
    : null;
  if (Object.keys(input).some(key => !["user_id", "action", "notes"].includes(key))
    || typeof input.user_id !== "string" || !isValidUUID(input.user_id)
    || action === null
    || notes.length < 10 || notes.length > 1000) {
    return json({ error: "Informe o desenvolvedor, a decisão e um motivo de 10 a 1000 caracteres." }, 400);
  }
  try {
    const { error } = await getAdminServiceClient().rpc("review_marketplace_developer_moderation", {
      p_user: input.user_id,
      p_actor: auth.userId,
      p_action: action,
      p_notes: notes,
    });
    if (error) return json({ error: "A revisão não foi confirmada. Atualize a fila e confira o estado do caso." }, error.code === "22023" ? 409 : 503);
    return json({ reviewed: true });
  } catch {
    return json({ error: "Não foi possível concluir a revisão." }, 503);
  }
}

