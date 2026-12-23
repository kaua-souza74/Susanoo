import { attachmentErrorResponse, assertMessageAccess, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET } from "@/lib/chat/attachments-server";
import { isUserAdmin } from "@/lib/admin/access";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json();
    const message = await assertMessageAccess(service, user, body?.message_id);
    // Só a equipe apaga mensagens (moderação); cliente e desenvolvedor não, para ninguém perder o histórico.
    if (!isUserAdmin(user)) return Response.json({ error: "Mensagens não podem ser apagadas." }, { status: 403 });
    const { data: attachments, error: attachmentError } = await service.from("message_attachments")
      .select("bucket,storage_path").eq("message_id", message.id);
    if (attachmentError) throw new Error(`Could not load message attachments: ${attachmentError.message}`);
    const { data: reservations, error: reservationError } = await service.from("p0c83_attachment_upload_reservations")
      .select("storage_path").eq("message_id", message.id).eq("status", "pending");
    if (reservationError) throw new Error(`Could not load pending attachment uploads: ${reservationError.message}`);
    const paths = [...new Set([
      ...(attachments ?? []).filter(item => item.bucket === CHAT_ATTACHMENT_BUCKET).map(item => item.storage_path),
      ...(reservations ?? []).map(item => item.storage_path),
    ])];
    const { error: deleteError } = await service.from("messages").delete().eq("id", message.id);
    if (deleteError) throw new Error(`Authorized message deletion failed: ${deleteError.message}`);
    let cleanupPending = false;
    if (paths.length) {
      const { error: removeError } = await service.storage.from(CHAT_ATTACHMENT_BUCKET).remove(paths);
      if (removeError) {
        cleanupPending = true;
        console.error("Message attachment object cleanup failed", { messageId: message.id, userId: user.id, error: removeError.message });
        const { error: queueError } = await service.from("p0c83_attachment_orphan_cleanup").upsert(
          paths.map(storage_path => ({ bucket: CHAT_ATTACHMENT_BUCKET, storage_path, reason: "message delete cleanup failed" })),
          { onConflict: "bucket,storage_path" },
        );
        if (queueError) console.error("Message attachment cleanup queue failed", { messageId: message.id, error: queueError.message });
      }
    }
    return Response.json({ deleted: true, cleanup_pending: cleanupPending });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
