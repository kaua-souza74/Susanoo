import { authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET } from "@/lib/chat/attachments-server";

// Read-only preflight, called before inserting a message with attachments.
export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  try {
    const { service } = await authenticateAttachmentRequest(request);
    const checks = await Promise.all([
      service.from("message_attachments").select("id").limit(0),
      service.from("p0c83_attachment_upload_reservations").select("idempotency_key").limit(0),
      service.from("p0c83_attachment_orphan_cleanup").select("storage_path").limit(0),
      service.storage.getBucket(CHAT_ATTACHMENT_BUCKET),
    ]);
    const bucket = checks[3].data;
    if (checks.some(result => result.error) || !bucket || bucket.public
      || !bucket.file_size_limit || bucket.file_size_limit < 5 * 1024 * 1024
      || !["image/jpeg", "image/png", "image/webp"].every(mime => bucket.allowed_mime_types?.includes(mime))) {
      return Response.json({ ready: false, error: "O envio privado de imagens ainda não está disponível. A equipe precisa concluir a configuração dos anexos. Nenhuma mensagem foi enviada." }, { status: 503, headers });
    }
    return Response.json({ ready: true }, { headers });
  } catch (error) {
    const status = error && typeof error === "object" && "status" in error && error.status === 401 ? 401 : 503;
    return Response.json({ ready: false, error: status === 401 ? "Entre novamente para enviar imagens." : "Não foi possível verificar o serviço de anexos. Nenhuma mensagem foi enviada." }, { status, headers });
  }
}
