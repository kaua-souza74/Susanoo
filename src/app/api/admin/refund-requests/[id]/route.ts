import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

/** Registra a resposta. O dinheiro é devolvido no painel do Mercado Pago; aqui só fica o registro e o aviso ao cliente. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  const body = await request.json().catch(() => null) as { status?: unknown; answer?: unknown } | null;
  const status = body?.status === "refunded" || body?.status === "refused" ? body.status : null;
  if (!status) return NextResponse.json({ error: "Escolha devolvido ou recusado." }, { status: 400 });
  const answer = typeof body?.answer === "string" ? body.answer.trim().slice(0, 1000) || null : null;
  if (status === "refused" && (answer?.length ?? 0) < 10) return NextResponse.json({ error: "Explique o motivo da recusa (pelo menos 10 letras)." }, { status: 400 });

  const db = getAdminServiceClient();
  const { data, error } = await db.from("refund_requests")
    .update({ status, answer, answered_at: new Date().toISOString(), answered_by: auth.userId })
    .eq("id", id).eq("status", "requested").select("user_id,project_name").maybeSingle();
  if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 503 });
  if (!data) return NextResponse.json({ error: "Este pedido já foi respondido." }, { status: 409 });
  if (data.user_id) await db.from("notifications").insert({
    user_id: data.user_id, type: "refund_request", read: false,
    title: status === "refunded" ? "Reembolso feito" : "Pedido de reembolso não aprovado",
    content: status === "refunded" ? `Devolvemos o valor do projeto ${data.project_name}. No Pix cai na hora; no cartão, aparece na próxima fatura ou na seguinte.` : `Projeto ${data.project_name}. Motivo: ${answer}. Se não concordar, responda no chat de suporte.`,
  });
  return NextResponse.json({ ok: true });
}
