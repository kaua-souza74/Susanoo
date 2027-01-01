import { ADMIN_NOTIFICATION_RECIPIENT_ID } from "@/lib/admin/notification-recipient";
import { isValidUUID } from "@/lib/admin/server";
import { AttachmentRequestError, attachmentErrorResponse, authenticateAttachmentRequest } from "@/lib/chat/attachments-server";

export const runtime = "nodejs";

/**
 * Pedido de reembolso feito pelo site. O Decreto 7.962/2013 (art. 5º) pede que a pessoa possa desistir
 * pelo mesmo meio da compra e receba a confirmação do pedido na hora. O motivo é sempre opcional.
 */
export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json().catch(() => null) as { project_id?: unknown; reason?: unknown } | null;
    if (typeof body?.project_id !== "string" || !isValidUUID(body.project_id)) throw new AttachmentRequestError("Compra inválida.");
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 1000) || null : null;

    const { data: project, error: projectError } = await service.from("projects").select("id,name,client_id").eq("id", body.project_id).maybeSingle();
    if (projectError) throw new Error(`Could not load project for refund request: ${projectError.message}`);
    if (!project || project.client_id !== user.id) throw new AttachmentRequestError("Compra não encontrada.", 404);

    const { data: saved, error } = await service.from("refund_requests")
      .insert({ project_id: project.id, project_name: project.name, user_id: user.id, reason })
      .select("id,project_id,status,answer,created_at").single();
    if (error?.code === "23505") throw new AttachmentRequestError("Seu pedido de reembolso já foi recebido e está em análise.", 409);
    if (error) throw new Error(`Could not save refund request: ${error.message}`);

    const { error: notifyError } = await service.from("notifications").insert([
      { user_id: user.id, type: "refund_request", read: false, title: "Recebemos seu pedido de reembolso", content: `O pedido do projeto ${project.name} foi registrado agora. A equipe responde por aqui e pelo chat de suporte.` },
      { user_id: ADMIN_NOTIFICATION_RECIPIENT_ID, type: "refund_request", read: false, title: "Novo pedido de reembolso", content: `Projeto ${project.name}. Abra Compras no painel para responder.` },
    ]);
    if (notifyError) console.error("Refund request notification failed", { requestId: saved.id, error: notifyError.message });
    return Response.json({ request: saved }, { status: 201 });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
