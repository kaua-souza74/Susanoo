import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: clients, error } = await supabase
      .from("profiles")
      .select("id, name, email, role, created_at, avatar_url, verified, deleted_at")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Erro ao consultar clientes" }, { status: 500 });
    }

    // Contas desativadas: o login está bloqueado no Auth.
    const blocked = new Set<string>();
    // Se a consulta ao Auth falhar, a lista sai mesmo assim, só sem marcar as desativadas.
    try {
      for (let page = 1; page <= 20; page++) {
        const { data, error: listError } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
        if (listError) break;
        const now = Date.now();
        for (const user of data.users) {
          const until = (user as { banned_until?: string | null }).banned_until;
          if (until && Date.parse(until) > now) blocked.add(user.id);
        }
        if (data.users.length < 1000) break;
      }
    } catch { /* sem status de bloqueio */ }

    const withStatus = (clients || []).map((client) => ({
      ...client,
      account_status: client.deleted_at ? "deleted" : blocked.has(client.id) ? "deactivated" : "active",
    }));
    return NextResponse.json({ clients: withStatus }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
