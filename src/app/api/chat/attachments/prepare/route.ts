import { randomUUID } from "node:crypto";
import { isUserAdmin } from "@/lib/admin/access";
import { attachmentErrorResponse, assertMessageAccess, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET, validateDeclaredFile } from "@/lib/chat/attachments-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json();
    const messageId = body?.message_id;
    const key = body?.idempotency_key;
    if (typeof key !== "string" || !/^[0-9a-f-]{36}$/i.test(key)) return Response.json({ error: "Identificador de envio inválido." }, { status: 400 });
    const file = validateDeclaredFile(body?.name, body?.mime_type, body?.size_bytes);
    const message = await assertMessageAccess(service, user, messageId);
    if (message.user_id !== user.id && !isUserAdmin(user)) {
      return Response.json({ error: "Anexos só podem ser incluídos na mensagem do próprio remetente." }, { status: 403 });
    }
    const pathId = randomUUID();
    const context = message.chat_id ? `chat/${message.chat_id}` : `project/${message.project_id}`;
    const path = `${context}/${user.id}/${pathId}.${file.extension}`;
    const { data: reservation, error: reserveError } = await service.rpc("reserve_chat_attachment", {
      p_user_id: user.id, p_message_id: message.id, p_key: key, p_path: path,
      p_mime: file.mimeType, p_size: file.sizeBytes, p_name: body.name,
    });
    if (reserveError) {
      if (reserveError.message.includes("ATTACHMENT_RATE_LIMIT")) return Response.json({ error: "Muitos anexos. Aguarde alguns minutos e tente novamente." }, { status: 429 });
      if (reserveError.message.includes("ATTACHMENT_COUNT_LIMIT") || reserveError.message.includes("ATTACHMENT_MESSAGE_SIZE_LIMIT")) return Response.json({ error: "Esta mensagem excede o limite de anexos." }, { status: 409 });
      if (reserveError.message.includes("IDEMPOTENCY_CONFLICT")) return Response.json({ error: "Este envio já foi iniciado com outros dados." }, { status: 409 });
      throw new Error(`Attachment reservation failed: ${reserveError.message}`);
    }
    const reserved = Array.isArray(reservation) ? reservation[0] : reservation;
    if (!reserved?.storage_path) throw new Error("Attachment reservation returned no path");
    const { data: signed, error: signedError } = await service.storage.from(CHAT_ATTACHMENT_BUCKET)
      .createSignedUploadUrl(reserved.storage_path, { upsert: false });
    if (signedError || !signed) throw new Error(`Signed upload creation failed: ${signedError?.message ?? "no token returned"}`);
    return Response.json({ path: reserved.storage_path, token: signed.token, signed_url: signed.signedUrl, bucket: CHAT_ATTACHMENT_BUCKET, idempotency_key: key });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
