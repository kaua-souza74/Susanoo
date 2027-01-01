import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { addDays, domainBalanceCents, formatCents, formatPlanDate, isIsoDate, PLAN_GRACE_DAYS, planState, SITE_PLANS, todayInBrazil, type SitePlan, type SitePlanId } from "@/lib/site-plans";

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const FAILED = "Não foi possível salvar. Tente de novo.";

type Body = { action?: unknown; paid_on?: unknown; months?: unknown; description?: unknown; value?: unknown; plan?: unknown; cost_cents?: unknown };

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return reply({ error: "Plano inválido." }, 400);
  const body = await request.json().catch(() => null) as Body | null;

  const db = getAdminServiceClient();
  const { data, error: loadError } = await db.from("site_plans").select("*,project:projects(name)").eq("id", id).maybeSingle();
  if (loadError) return reply({ error: "Não foi possível carregar o plano." }, 503);
  if (!data) return reply({ error: "Plano não encontrado." }, 404);
  const plan = data as SitePlan & { project: { name: string } | null };
  if (plan.cancelled_at) return reply({ error: "Este plano já foi cancelado." }, 409);

  const today = todayInBrazil();
  const site = plan.project?.name ?? "seu site";
  const update = async (values: Partial<SitePlan>) => !(await db.from("site_plans").update(values).eq("id", id)).error;
  const notify = async (title: string, content: string) => !(await db.from("notifications").insert({ user_id: plan.client_id, type: "site_plan", read: false, title, content })).error;

  switch (body?.action) {
    case "payment": {
      if (!isIsoDate(body.paid_on) || body.paid_on > today) return reply({ error: "Informe o dia em que o Pix caiu." }, 400);
      const months = Number(body.months ?? 1);
      if (!Number.isInteger(months) || months < 1 || months > 12) return reply({ error: "Informe de 1 a 12 meses." }, 400);
      const { error } = await db.rpc("record_site_plan_payment", { p_plan: id, p_paid_on: body.paid_on, p_months: months, p_admin: auth.userId });
      if (error?.code === "23505") return reply({ error: "Já existe um pagamento deste plano nesse dia." }, 409);
      return error ? reply({ error: FAILED }, 503) : reply({ ok: true });
    }
    case "undo_payment": {
      const { error } = await db.rpc("undo_site_plan_payment", { p_plan: id });
      return error ? reply({ error: error.message.includes("PAYMENT_NOT_FOUND") ? "Não há pagamento para desfazer." : FAILED }, error.message.includes("PAYMENT_NOT_FOUND") ? 409 : 503) : reply({ ok: true });
    }
    case "adjustment": {
      const description = typeof body.description === "string" ? body.description.trim() : "";
      if (description.length < 3 || description.length > 300) return reply({ error: "Descreva o ajuste em até 300 letras." }, 400);
      const limit = SITE_PLANS[plan.plan].adjustments;
      const { count, error: countError } = await db.from("site_plan_adjustments").select("id", { count: "exact", head: true }).eq("plan_id", id).gte("done_on", `${today.slice(0, 7)}-01`);
      if (countError) return reply({ error: FAILED }, 503);
      if ((count ?? 0) >= limit) return reply({ error: limit ? `Os ${limit} ajustes deste mês já foram usados. O próximo é orçamento à parte.` : "O plano No ar não inclui ajustes. Este é orçamento à parte." }, 409);
      const { error } = await db.from("site_plan_adjustments").insert({ plan_id: id, description, done_on: today, recorded_by: auth.userId });
      return error ? reply({ error: FAILED }, 503) : reply({ ok: true });
    }
    case "remind": {
      const state = planState(plan, today);
      const content = state === "ok"
        ? `A mensalidade do site ${site} (${formatCents(plan.price_cents)}) vence em ${formatPlanDate(plan.paid_until)}. Peça a chave Pix no chat de suporte.`
        : state === "grace"
          ? `A mensalidade do site ${site} venceu em ${formatPlanDate(plan.paid_until)}. Pague até ${formatPlanDate(addDays(plan.paid_until, PLAN_GRACE_DAYS))} para o site continuar no ar. Peça a chave Pix no chat de suporte.`
          : `A mensalidade do site ${site} está em aberto desde ${formatPlanDate(plan.paid_until)}. Fale com a equipe no chat de suporte para regularizar.`;
      return await notify("Mensalidade do seu site", content) ? reply({ ok: true }) : reply({ error: "Não foi possível avisar o cliente." }, 503);
    }
    case "off_air": {
      if (typeof body.value !== "boolean") return reply({ error: "Ação inválida." }, 400);
      if (body.value && planState(plan, today) !== "overdue") return reply({ error: `O site só sai do ar depois dos ${PLAN_GRACE_DAYS} dias de tolerância.` }, 409);
      if (!await update({ off_air: body.value })) return reply({ error: FAILED }, 503);
      await notify(body.value ? "Seu site está temporariamente fora do ar" : "Seu site voltou ao ar", body.value
        ? `O site ${site} saiu do ar porque a mensalidade está em aberto. Nada foi apagado: ele volta quando o pagamento for confirmado.`
        : `O site ${site} está no ar de novo. Obrigado!`);
      return reply({ ok: true });
    }
    case "change_plan": {
      const next = typeof body.plan === "string" && Object.hasOwn(SITE_PLANS, body.plan) ? body.plan as SitePlanId : null;
      if (!next) return reply({ error: "Plano inválido." }, 400);
      return await update({ plan: next, price_cents: SITE_PLANS[next].priceCents }) ? reply({ ok: true }) : reply({ error: FAILED }, 503);
    }
    case "domain": {
      const cost = Number(body.cost_cents);
      if (!Number.isInteger(cost) || cost < 0 || cost > 100_000) return reply({ error: "Valor do domínio inválido." }, 400);
      if (cost > 0 && (!isIsoDate(body.paid_on) || body.paid_on > today)) return reply({ error: "Informe o dia em que o domínio foi pago." }, 400);
      return await update({ domain_cost_cents: cost, domain_paid_on: cost ? body.paid_on as string : null }) ? reply({ ok: true }) : reply({ error: FAILED }, 503);
    }
    case "cancel": {
      const balance = domainBalanceCents(plan, today);
      if (!await update({ cancelled_at: new Date().toISOString() })) return reply({ error: FAILED }, 503);
      await notify("Plano mensal cancelado", `O plano do site ${site} foi cancelado, sem multa.${plan.paid_until > today ? ` Ele continua no ar até ${formatPlanDate(plan.paid_until)}, que já está pago.` : ""}${balance ? ` Falta acertar ${formatCents(balance)} do domínio que a Susanoo adiantou.` : ""}`);
      return reply({ ok: true, domain_balance_cents: balance });
    }
    default:
      return reply({ error: "Ação inválida." }, 400);
  }
}
