import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isIsoDate, SITE_PLANS, todayInBrazil, type SitePlanId } from "@/lib/site-plans";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/** Planos mensais com cliente, ajustes do mês e pagamentos; e os projetos que ainda não têm plano. */
export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const db = getAdminServiceClient();
  const monthStart = `${todayInBrazil().slice(0, 7)}-01`;
  const [plans, projects] = await Promise.all([
    db.from("site_plans").select("*,project:projects(name,deploy_url),payments:site_plan_payments(id,amount_cents,months,paid_on,created_at),adjustments:site_plan_adjustments(id,description,done_on)")
      .gte("adjustments.done_on", monthStart).order("paid_until"),
    db.from("projects").select("id,name,client_id").not("client_id", "is", null).order("created_at", { ascending: false }),
  ]);
  if (plans.error || projects.error) return reply({ error: "Não foi possível carregar os planos." }, 503);
  const ids = [...new Set([...plans.data.map((plan) => plan.client_id), ...projects.data.map((project) => project.client_id)])];
  const { data: people, error } = ids.length ? await db.from("profiles").select("id,name,email").in("id", ids) : { data: [], error: null };
  if (error) return reply({ error: "Não foi possível carregar os clientes." }, 503);
  const names = new Map((people ?? []).map((person) => [person.id, person.name || person.email || "Sem nome"]));
  const taken = new Set(plans.data.filter((plan) => !plan.cancelled_at).map((plan) => plan.project_id));
  return reply({
    plans: plans.data.map((plan) => ({ ...plan, client_name: names.get(plan.client_id) ?? "Sem nome" })),
    available: projects.data.filter((project) => !taken.has(project.id)).map((project) => ({ id: project.id, name: project.name, client_name: names.get(project.client_id) ?? "Sem nome" })),
  });
}

/** Começa um plano a partir do primeiro Pix recebido. */
export async function POST(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const body = await request.json().catch(() => null) as { project_id?: unknown; plan?: unknown; paid_on?: unknown } | null;
  const projectId = typeof body?.project_id === "string" && isValidUUID(body.project_id) ? body.project_id : null;
  const planId = typeof body?.plan === "string" && Object.hasOwn(SITE_PLANS, body.plan) ? body.plan as SitePlanId : null;
  if (!projectId || !planId) return reply({ error: "Escolha o projeto e o plano." }, 400);
  if (!isIsoDate(body?.paid_on) || body.paid_on > todayInBrazil()) return reply({ error: "Informe o dia em que o Pix caiu." }, 400);

  const db = getAdminServiceClient();
  const { data: project, error: projectError } = await db.from("projects").select("id,name,client_id").eq("id", projectId).maybeSingle();
  if (projectError) return reply({ error: "Não foi possível conferir o projeto." }, 503);
  if (!project?.client_id) return reply({ error: "Este projeto não tem cliente." }, 404);

  const { data: created, error } = await db.from("site_plans")
    .insert({ project_id: project.id, client_id: project.client_id, plan: planId, price_cents: SITE_PLANS[planId].priceCents, started_on: body.paid_on, paid_until: body.paid_on })
    .select("id").single();
  if (error?.code === "23505") return reply({ error: "Este projeto já tem um plano ativo." }, 409);
  if (error) return reply({ error: "Não foi possível criar o plano." }, 503);
  const { error: paymentError } = await db.rpc("record_site_plan_payment", { p_plan: created.id, p_paid_on: body.paid_on, p_months: 1, p_admin: auth.userId });
  if (paymentError) return reply({ error: "O plano foi criado, mas o pagamento não foi registrado. Registre pela lista." }, 503);
  await db.from("notifications").insert({
    user_id: project.client_id, type: "site_plan", read: false, title: `Plano ${SITE_PLANS[planId].name} ativo`,
    content: `O plano mensal do projeto ${project.name} começou. Você acompanha o vencimento e os ajustes em Minhas compras.`,
  });
  return reply({ ok: true }, 201);
}
