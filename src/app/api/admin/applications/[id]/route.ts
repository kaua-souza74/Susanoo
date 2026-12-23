import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";

/** Aprova ou recusa a candidatura de um desenvolvedor e avisa a pessoa. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response;
  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Candidatura inválida" }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { status?: unknown; feedback?: unknown } | null;
  const status = body?.status === "approved" || body?.status === "rejected" ? body.status : null;
  if (!status) return NextResponse.json({ error: "Escolha aprovar ou recusar" }, { status: 400 });
  const feedback = typeof body?.feedback === "string" ? body.feedback.trim().slice(0, 500) || null : null;
  if (status === "rejected" && !feedback) return NextResponse.json({ error: "Escreva o motivo da recusa" }, { status: 400 });

  const db = getAdminServiceClient();
  const { error } = await db.from("developer_applications").update({ status, feedback, reviewed_at: new Date().toISOString() }).eq("user_id", id);
  if (error) return NextResponse.json({ error: "Não foi possível salvar." }, { status: 503 });
  await db.from("notifications").insert({
    user_id: id,
    title: status === "approved" ? "Candidatura aprovada" : "Candidatura não aprovada",
    content: status === "approved" ? "Seu perfil de desenvolvedor foi aprovado. Bem-vindo à Susanoo!" : `Motivo: ${feedback}. Você pode ajustar e enviar de novo em /candidatura.`,
  });
  return NextResponse.json({ ok: true });
}
