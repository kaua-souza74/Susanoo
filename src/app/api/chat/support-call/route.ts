import { isUserAdmin } from "@/lib/admin/access";
import { ADMIN_NOTIFICATION_RECIPIENT_ID } from "@/lib/admin/notification-recipient";
import { AttachmentRequestError, attachmentErrorResponse, authenticateAttachmentRequest } from "@/lib/chat/attachments-server";
import { isChatMember } from "@/lib/chat/support-access";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Service = Awaited<ReturnType<typeof authenticateAttachmentRequest>>["service"];

async function readTarget(request: Request) {
  const body = await request.json().catch(() => null) as { chat_id?: unknown; project_id?: unknown; reason?: unknown } | null;
  const chatId = typeof body?.chat_id === "string" && UUID.test(body.chat_id) ? body.chat_id : null;
  const projectId = typeof body?.project_id === "string" && UUID.test(body.project_id) ? body.project_id : null;
  if (Boolean(chatId) === Boolean(projectId)) throw new AttachmentRequestError("Conversa inválida.");
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 500) || null : null;
  return { column: chatId ? "chat_id" as const : "project_id" as const, id: (chatId ?? projectId)!, reason };
}

/** Pessoas da conversa. Sem participante (ou conversa de suporte, que já é da equipe), não há o que chamar. */
async function conversation(service: Service, column: "chat_id" | "project_id", id: string, userId: string) {
  if (column === "chat_id") {
    const { data, error } = await service.from("chats").select("id,name,type,user_id,participants").eq("id", id).maybeSingle();
    if (error) throw new Error(`Could not load chat for support call: ${error.message}`);
    if (!data) throw new AttachmentRequestError("Conversa não encontrada.", 404);
    const people = [...new Set([data.user_id, ...(data.participants ?? [])].filter((person): person is string => Boolean(person)))];
    return { member: isChatMember(data, userId), alreadyTeam: data.type === "support" || data.type === "group", people };
  }
  const { data, error } = await service.from("projects").select("id,client_id,developer_id").eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load project for support call: ${error.message}`);
  if (!data) throw new AttachmentRequestError("Conversa não encontrada.", 404);
  return {
    member: data.client_id === userId || data.developer_id === userId,
    alreadyTeam: !data.developer_id,
    people: [data.client_id, data.developer_id].filter((person): person is string => Boolean(person)),
  };
}

async function notify(service: Service, people: string[], title: string, content: string) {
  const { error } = await service.from("notifications").insert(people.map((user_id) => ({ user_id, title, content, type: "support_call", read: false })));
  if (error) console.error("Support call notification failed", { error: error.message });
}

/** Cliente ou desenvolvedor abre a própria conversa para a equipe. */
export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const { column, id, reason } = await readTarget(request);
    const context = await conversation(service, column, id, user.id);
    if (!context.member) throw new AttachmentRequestError("Sem acesso a esta conversa.", 403);
    if (context.alreadyTeam) throw new AttachmentRequestError("A equipe Susanoo já participa desta conversa.", 409);

    const now = new Date().toISOString();
    // Um chamado vencido ainda ocupa a vaga de "aberto": fecha antes de criar outro.
    const { error: expireError } = await service.from("support_calls").update({ closed_at: now }).eq(column, id).is("closed_at", null).lte("expires_at", now);
    if (expireError) throw new Error(`Could not expire support call: ${expireError.message}`);
    const { data: call, error } = await service.from("support_calls").insert({ [column]: id, opened_by: user.id, reason }).select("id,opened_by,created_at,expires_at").single();
    if (error?.code === "23505") throw new AttachmentRequestError("A Susanoo já foi chamada nesta conversa.", 409);
    if (error) throw new Error(`Could not open support call: ${error.message}`);

    await Promise.all([
      notify(service, [ADMIN_NOTIFICATION_RECIPIENT_ID], "Chamaram a Susanoo em uma conversa", `${reason ? `Motivo: ${reason}. ` : ""}Abra Mensagens no painel para ver a conversa e responder.`),
      notify(service, context.people.filter((person) => person !== user.id), "A Susanoo foi chamada para a conversa", "A outra pessoa pediu ajuda da equipe. Enquanto o chamado estiver aberto, a equipe Susanoo lê esta conversa e pode responder."),
    ]);
    return Response.json({ call }, { status: 201 });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}

/** Encerra o acesso da equipe. Só quem chamou ou a própria equipe, para a outra parte não cortar uma reclamação. */
export async function DELETE(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const { column, id } = await readTarget(request);
    const { data: call, error } = await service.from("support_calls").select("id,opened_by").eq(column, id).is("closed_at", null).maybeSingle();
    if (error) throw new Error(`Could not load support call: ${error.message}`);
    if (!call) return Response.json({ closed: true });
    if (call.opened_by !== user.id && !isUserAdmin(user)) throw new AttachmentRequestError("Só quem chamou a Susanoo pode encerrar o chamado.", 403);
    const { error: closeError } = await service.from("support_calls").update({ closed_at: new Date().toISOString(), closed_by: user.id }).eq("id", call.id);
    if (closeError) throw new Error(`Could not close support call: ${closeError.message}`);
    return Response.json({ closed: true });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
