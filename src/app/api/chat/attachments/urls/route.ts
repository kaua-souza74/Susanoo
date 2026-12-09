import { attachmentErrorResponse, assertMessagesAccess, authenticateAttachmentRequest, CHAT_ATTACHMENT_BUCKET } from "@/lib/chat/attachments-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json();
    const ids: unknown = body?.attachment_ids;
    if (!Array.isArray(ids) || ids.length > 50 || ids.some(id => typeof id !== "string")) return Response.json({ error: "Lista de anexos inválida." }, { status: 400 });
    if (ids.length === 0) return Response.json({ urls: [] });
    const { data: attachments, error } = await service.from("message_attachments")
      .select("id,message_id,bucket,storage_path,mime_type,original_name,created_at")
      .in("id", ids as string[]).eq("bucket", CHAT_ATTACHMENT_BUCKET);
    if (error) throw new Error(`Could not load attachment metadata: ${error.message}`);
    if (!attachments || attachments.length !== new Set(ids).size) throw new Error("Attachment lookup returned unexpected rows");
    await assertMessagesAccess(service, user, [...new Set(attachments.map(attachment => attachment.message_id))]);
    const { data: signed, error: signError } = await service.storage.from(CHAT_ATTACHMENT_BUCKET)
      .createSignedUrls(attachments.map(attachment => attachment.storage_path), 600);
    if (signError || !signed) throw new Error(`Signed URL creation failed: ${signError?.message ?? "no URLs returned"}`);
    const byPath = new Map(signed.map(item => [item.path, item.signedUrl]));
    const urls = attachments.map(attachment => ({
      id: attachment.id, message_id: attachment.message_id, mime_type: attachment.mime_type,
      original_name: attachment.original_name, created_at: attachment.created_at,
      url: byPath.get(attachment.storage_path) ?? null, expires_at: new Date(Date.now() + 600_000).toISOString(),
    }));
    if (urls.some(item => !item.url)) {
      return Response.json({ error: "Um ou mais anexos não estão mais disponíveis." }, { status: 404 });
    }
    return Response.json({ urls });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
