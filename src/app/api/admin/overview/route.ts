import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;

  try {
    const client = getAdminServiceClient();
    const [profiles, projects, tasks, interests] = await Promise.all([
      client.from("profiles").select("id", { count: "exact", head: true }).eq("role", "client"),
      client.from("projects").select("id", { count: "exact", head: true }),
      client.from("tasks").select("id", { count: "exact", head: true }).or("status.is.null,status.neq.done"),
      client.from("client_interests").select("segment").order("created_at", { ascending: false }).limit(1000),
    ]);
    if (profiles.error || projects.error || tasks.error) {
      return NextResponse.json({ error: "Não foi possível carregar os indicadores administrativos." }, { status: 500 });
    }
    // This optional feature is not installed in the current Production schema.
    // Permission failures and other database errors must still be reported.
    const missingInterests = interests.error
      && ["42P01", "PGRST205"].includes(interests.error.code)
      && /client_interests/i.test(`${interests.error.message} ${interests.error.details ?? ""}`);
    if (interests.error && !missingInterests) {
      return NextResponse.json({ error: "Não foi possível carregar as pesquisas de interesse." }, { status: 500 });
    }
    // Dados reais para o painel: projetos, catálogo, cadastros e pedidos sob medida.
    const since = new Date(Date.now() - 90 * 86400000).toISOString();
    const [projectRows, templateRows, signupRows, requestRows, pendingTemplates, developers, recentClients] = await Promise.all([
      client.from("projects").select("id,name,description,created_at,status,manual_progress,deploy_url,client_id,developer_id").order("created_at", { ascending: false }).limit(500),
      client.from("marketplace_templates").select("id,name,price,status,views,cover_images,created_at").order("created_at", { ascending: false }).limit(500),
      client.from("profiles").select("created_at,role").gte("created_at", since).order("created_at", { ascending: false }).limit(5000),
      client.from("custom_site_requests").select("id,status,created_at,project_name").order("created_at", { ascending: false }).limit(500),
      client.from("marketplace_templates").select("id", { count: "exact", head: true }).eq("status", "pending"),
      client.from("profiles").select("id", { count: "exact", head: true }).eq("role", "developer"),
      client.from("profiles").select("id,name,email,avatar_url,created_at").eq("role", "client").order("created_at", { ascending: false }).limit(6),
    ]);
    const optional = <T,>(r: { data: T | null; error: unknown }) => (r.error ? null : r.data);
    return NextResponse.json({
      stats: { clients: profiles.count ?? 0, activeProjects: projects.count ?? 0, pendingTasks: tasks.count ?? 0, developers: developers.count ?? 0, pendingTemplates: pendingTemplates.count ?? 0 },
      projects: optional(projectRows) ?? [],
      templates: optional(templateRows) ?? [],
      signups: optional(signupRows) ?? [],
      requests: optional(requestRows) ?? [],
      recentClients: optional(recentClients) ?? [],
      clientInterests: missingInterests ? [] : interests.data ?? [],
      interestsAvailable: !missingInterests,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Não foi possível carregar a visão administrativa." }, { status: 500 });
  }
}
