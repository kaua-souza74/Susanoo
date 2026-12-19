import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { safeExternalHttpUrl } from "@/lib/external-url";

const STATUSES = new Set(["submitted", "triage", "quoted", "accepted", "in_progress", "delivered", "cancelled"]);

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  try {
    const { data, error } = await getAdminServiceClient().from("custom_site_requests")
      .select("id,project_name,business_type,description,requirements,budget_range,desired_deadline,reference_url,assignment_type,status,chat_id,created_at,client:profiles!custom_site_requests_client_profile_fkey(name,email),developer:profiles!custom_site_requests_preferred_developer_id_fkey(name,email)")
      .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: "Não foi possível carregar os pedidos." }, { status: 500 });
    const requests = (data ?? []).map(row => ({
      ...row,
      reference_url: safeExternalHttpUrl(row.reference_url),
    }));
    return NextResponse.json({ requests }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar os pedidos." }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Payload inválido." }, { status: 400 });
  }
  if (Object.keys(body).some(key => !["id", "status"].includes(key))
      || typeof body.id !== "string" || !isValidUUID(body.id)
      || typeof body.status !== "string" || !STATUSES.has(body.status)) {
    return NextResponse.json({ error: "ID, status ou campos inválidos." }, { status: 400 });
  }
  try {
    const { data, error } = await getAdminServiceClient().from("custom_site_requests")
      .update({ status: body.status, updated_at: new Date().toISOString() })
      .eq("id", body.id).select("id,status").maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível atualizar o pedido." }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
    return NextResponse.json({ request: data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível atualizar o pedido." }, { status: 500 });
  }
}

/** Apaga só o pedido de site personalizado; a conversa vinculada continua no chat. */
export async function DELETE(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !isValidUUID(id)) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  try {
    const { data, error } = await getAdminServiceClient().from("custom_site_requests")
      .delete().eq("id", id).select("id").maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível apagar o pedido." }, { status: 500 });
    if (!data) return NextResponse.json({ error: "Pedido não encontrado." }, { status: 404 });
    return NextResponse.json({ deleted: data.id }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível apagar o pedido." }, { status: 500 });
  }
}
