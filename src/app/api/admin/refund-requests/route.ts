import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

/** Pedidos de reembolso em aberto, do mais antigo para o mais novo. */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const db = getAdminServiceClient();
  const { data, error } = await db.from("refund_requests").select("id,project_name,user_id,reason,created_at,project:projects(created_at)").eq("status", "requested").order("created_at");
  if (error) return NextResponse.json({ error: "Não foi possível carregar os pedidos de reembolso." }, { status: 503 });
  const ids = [...new Set(data.flatMap((row) => row.user_id ?? []))];
  const { data: people } = ids.length ? await db.from("profiles").select("id,name,email").in("id", ids) : { data: [] };
  const names = new Map((people ?? []).map((person) => [person.id, person.name || person.email]));
  return NextResponse.json({ requests: data.map((row) => ({ ...row, client_name: names.get(row.user_id) ?? "Conta excluída" })) }, { headers: { "Cache-Control": "private, no-store" } });
}
