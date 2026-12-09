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
      .select("id, name, email, role, created_at, avatar_url, verified")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: "Erro ao consultar clientes" }, { status: 500 });
    }

    return NextResponse.json({ clients: clients || [] }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
