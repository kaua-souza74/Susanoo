import { authenticateAttachmentRequest, attachmentErrorResponse, AttachmentRequestError } from "@/lib/chat/attachments-server";
import { isUserAdmin } from "@/lib/admin/access";

export const runtime = "nodejs";

const ALLOWED_BUCKET = "chat_attachments_v2";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const SAFE_ATTACHMENT_PATH = new RegExp(`^(?:chat|project)/${UUID}/${UUID}/${UUID}\\.(?:jpg|png|webp)$`, "i");

export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    if (!isUserAdmin(user)) throw new AttachmentRequestError("Acesso administrativo necessário.", 403);
    const body = await request.json().catch(() => ({}));
    const limit = Number.isInteger(body?.limit) ? Math.min(10, Math.max(1, body.limit)) : 10;
    const { data: items, error: claimError } = await service.rpc("p0c84_claim_attachment_cleanup", { p_limit: limit });
    if (claimError || !items) throw new Error(`Could not claim cleanup queue: ${claimError?.message ?? "empty result"}`);
    let done = 0;
    let failed = 0;
    for (const item of items) {
      if (item.bucket !== ALLOWED_BUCKET || typeof item.storage_path !== "string" || !SAFE_ATTACHMENT_PATH.test(item.storage_path)) {
        const { error } = await service.from("p0c83_attachment_orphan_cleanup")
          .update({ state: "FAILED", retry_count: Math.max(5, Number(item.retry_count) || 0), last_error: "PATH_NOT_ALLOWLISTED", updated_at: new Date().toISOString() })
          .eq("id", item.id).eq("state", "PROCESSING");
        if (error) throw new Error(`Could not close invalid cleanup row: ${error.message}`);
        failed++;
        continue;
      }
      const { error: removeError } = await service.storage.from(ALLOWED_BUCKET).remove([item.storage_path]);
      if (removeError) {
        const attempts = Number(item.retry_count) || 1;
        const { error } = await service.from("p0c83_attachment_orphan_cleanup")
          .update({ state: attempts >= 5 ? "FAILED" : "PENDING", retry_count: attempts, last_error: "STORAGE_REMOVE_FAILED", updated_at: new Date().toISOString() })
          .eq("id", item.id).eq("state", "PROCESSING");
        if (error) throw new Error(`Could not update cleanup retry: ${error.message}`);
        failed++;
      } else {
        const { error } = await service.from("p0c83_attachment_orphan_cleanup")
          .update({ state: "DONE", resolved_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() })
          .eq("id", item.id).eq("state", "PROCESSING");
        if (error) throw new Error(`Could not complete cleanup row: ${error.message}`);
        done++;
      }
    }
    return Response.json({ claimed: items.length, done, failed }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
