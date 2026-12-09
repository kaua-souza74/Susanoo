import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) {
    return auth.response;
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: teamProfiles, error } = await supabase
      .from("profiles")
      .select("id, name, email, role")
      .or("role.eq.developer,role.eq.Desenvolvedor,role.eq.admin,role.eq.Administrador")
      .order("name", { ascending: true });

    if (error) {
      return NextResponse.json({ error: "Erro ao consultar equipe" }, { status: 500 });
    }

    return NextResponse.json({ team: teamProfiles || [] }, { status: 200 });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500 });
  }
}
