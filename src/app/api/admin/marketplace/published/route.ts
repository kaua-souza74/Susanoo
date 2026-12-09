import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

const HEADERS = { "Cache-Control": "no-store, max-age=0" };

/** Sites publicados no Marketplace, com o nome do desenvolvedor (somente leitura para o admin). */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: HEADERS });
  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("marketplace_templates")
      .select("id,dev_id,name,description,category,demo_url,price,cover_images,tags,views,sales_count,created_at")
      .eq("status", "approved")
      .order("created_at", { ascending: false });
    if (error) return NextResponse.json({ error: "Não foi possível carregar o Marketplace." }, { status: 500, headers: HEADERS });
    const devIds = [...new Set((data ?? []).map((t) => t.dev_id))];
    const { data: devs } = devIds.length
      ? await supabase.from("profiles").select("id,name,email").in("id", devIds)
      : { data: [] as { id: string; name: string | null; email: string | null }[] };
    const byId = new Map((devs ?? []).map((d) => [d.id, d]));
    const templates = (data ?? []).map((t) => ({
      ...t,
      demo_url: /^https?:\/\//i.test(t.demo_url ?? "") ? t.demo_url : null,
      developer: byId.get(t.dev_id) ?? null,
    }));
    return NextResponse.json({ templates }, { status: 200, headers: HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: HEADERS });
  }
}
