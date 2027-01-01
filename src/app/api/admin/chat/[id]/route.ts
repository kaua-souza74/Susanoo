import { attachmentErrorResponse, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET } from "@/lib/chat/attachments-server";
import { isUserAdmin } from "@/lib/admin/access";
import { adminMayReadChat, openSupportCalls } from "@/lib/chat/support-access";

export const runtime = "nodejs";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    if (!isUserAdmin(user)) return Response.json({ error: "Acesso administrativo necessário." }, { status: 403 });
    const { id } = await context.params;
    const { data: chat, error: chatError } = await service.from("chats").select("id,type,user_id,participants").eq("id", id).maybeSingle();
    if (chatError) throw new Error(`Could not load chat to delete: ${chatError.message}`);
    if (!chat) return Response.json({ error: "Conversa não encontrada." }, { status: 404 });
    if (!adminMayReadChat(chat, user.id, await openSupportCalls(service))) return Response.json({ error: "Esta conversa é particular." }, { status: 403 });
    const messageIds: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await service.from("messages").select("id").eq("chat_id", id).order("id").range(offset, offset + 999);
      if (error) throw new Error(`Could not load chat messages for cleanup: ${error.message}`);
      messageIds.push(...(data ?? []).map(message => message.id));
      if (!data || data.length < 1000) break;
    }
    const paths = new Set<string>();
    for (let offset = 0; offset < messageIds.length; offset += 500) {
      const batch = messageIds.slice(offset, offset + 500);
      const [attachmentsResult, reservationsResult] = await Promise.all([
        service.from("message_attachments").select("bucket,storage_path").in("message_id", batch),
        service.from("p0c83_attachment_upload_reservations").select("storage_path").in("message_id", batch),
      ]);
      if (attachmentsResult.error) throw new Error(`Could not load group attachments: ${attachmentsResult.error.message}`);
      if (reservationsResult.error) throw new Error(`Could not load pending group uploads: ${reservationsResult.error.message}`);
      for (const row of attachmentsResult.data ?? []) if (row.bucket === CHAT_ATTACHMENT_BUCKET) paths.add(row.storage_path);
      for (const row of reservationsResult.data ?? []) paths.add(row.storage_path);
    }
    const { data: deleted, error: deleteError } = await service.rpc("delete_chat_with_messages", { p_chat_id: id });
    if (deleteError) throw new Error(`Authorized chat deletion failed: ${deleteError.message}`);
    if (!deleted) return Response.json({ error: "Conversa não foi removida." }, { status: 409 });
    let cleanupPending = false;
    for (let offset = 0; offset < paths.size; offset += 100) {
      const batch = [...paths].slice(offset, offset + 100);
      const { error } = await service.storage.from(CHAT_ATTACHMENT_BUCKET).remove(batch);
      if (!error) continue;
      cleanupPending = true;
      console.error("Admin chat attachment cleanup failed", { chatId: id, userId: user.id, error: error.message });
      const { error: queueError } = await service.from("p0c83_attachment_orphan_cleanup").upsert(
        batch.map(storage_path => ({ bucket: CHAT_ATTACHMENT_BUCKET, storage_path, reason: "admin chat deletion cleanup failed" })),
        { onConflict: "bucket,storage_path" },
      );
      if (queueError) console.error("Admin chat cleanup queue failed", { chatId: id, error: queueError.message });
    }
    return Response.json({ deleted: true, cleanup_pending: cleanupPending });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
