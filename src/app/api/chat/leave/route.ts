import { createClient } from "@supabase/supabase-js";
import { attachmentErrorResponse, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET } from "@/lib/chat/attachments-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { user, token, service } = await authenticateAttachmentRequest(request);
    const body = await request.json();
    const chatId = body?.chat_id;
    const { data: chat, error: chatError } = await service.from("chats").select("id,type,user_id,participants").eq("id", chatId).maybeSingle();
    if (chatError) throw new Error(`Could not load chat for leave authorization: ${chatError.message}`);
    const participants = Array.isArray(chat?.participants) ? chat.participants : [];
    const ownsSupport = chat?.type === "support" && chat.user_id === user.id;
    if (!chat || !(chat.user_id === user.id || participants.includes(user.id))) return Response.json({ error: "Sem acesso a esta conversa." }, { status: 403 });
    const paths = new Set<string>();
    if (ownsSupport) {
      const ids: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data: messages, error: messagesError } = await service.from("messages").select("id").eq("chat_id", chat.id).order("id").range(offset, offset + 999);
        if (messagesError) throw new Error(`Could not load support messages for cleanup: ${messagesError.message}`);
        ids.push(...(messages ?? []).map(message => message.id));
        if (!messages || messages.length < 1000) break;
      }
      for (let offset = 0; offset < ids.length; offset += 500) {
        const batch = ids.slice(offset, offset + 500);
        const [attachmentsResult, reservationsResult] = await Promise.all([
          service.from("message_attachments").select("bucket,storage_path").in("message_id", batch),
          service.from("p0c83_attachment_upload_reservations").select("storage_path").in("message_id", batch),
        ]);
        if (attachmentsResult.error) throw new Error(`Could not load support attachments: ${attachmentsResult.error.message}`);
        if (reservationsResult.error) throw new Error(`Could not load support upload reservations: ${reservationsResult.error.message}`);
        for (const row of attachmentsResult.data ?? []) if (row.bucket === CHAT_ATTACHMENT_BUCKET) paths.add(row.storage_path);
        for (const row of reservationsResult.data ?? []) paths.add(row.storage_path);
      }
    }
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("Missing Supabase configuration");
    const callerClient = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: left, error: leaveError } = await callerClient.rpc("leave_chat", { p_chat_id: chat.id });
    if (leaveError) throw new Error(`Could not leave chat: ${leaveError.message}`);
    if (!left) return Response.json({ error: "A conversa não foi removida." }, { status: 409 });
    let cleanupPending = false;
    if (paths.size) {
      const allPaths = [...paths];
      for (let offset = 0; offset < allPaths.length; offset += 100) {
        const batch = allPaths.slice(offset, offset + 100);
        const { error } = await service.storage.from(CHAT_ATTACHMENT_BUCKET).remove(batch);
        if (!error) {
          const { error: resolvedError } = await service.from("p0c83_attachment_orphan_cleanup")
            .update({ state: "DONE", resolved_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("bucket", CHAT_ATTACHMENT_BUCKET).in("storage_path", batch);
          if (resolvedError) cleanupPending = true;
          continue;
        }
        cleanupPending = true;
        console.error("Support chat attachment cleanup failed", { chatId: chat.id, userId: user.id, error: error.message });
        const { error: queueError } = await service.from("p0c83_attachment_orphan_cleanup").upsert(
          batch.map(storage_path => ({ bucket: CHAT_ATTACHMENT_BUCKET, storage_path, reason: "support chat leave cleanup failed" })),
          { onConflict: "bucket,storage_path" },
        );
        if (queueError) console.error("Support chat cleanup queue failed", { chatId: chat.id, error: queueError.message });
      }
    }
    return Response.json({ left: true, cleanup_pending: cleanupPending });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
