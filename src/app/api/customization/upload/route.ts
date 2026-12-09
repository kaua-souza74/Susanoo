import { AttachmentRequestError, attachmentErrorResponse, authenticateAttachmentRequest } from "@/lib/chat/attachments-server";
import { assertDailyLimit, loadProjectForCapture, storeCapture } from "@/lib/customization/captures-server";

export const runtime = "nodejs";

const MAX_FILES = 8;
const MAX_UPLOADS_PER_DAY = 30;

/** Recebe prints enviados pelo cliente ou pelo desenvolvedor (projetos que não estão publicados). */
export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const form = await request.formData().catch(() => null);
    if (!form) throw new AttachmentRequestError("Envio inválido.");
    const project = await loadProjectForCapture(service, user, form.get("project_id"));
    const files = form.getAll("files").filter((f): f is File => f instanceof File).slice(0, MAX_FILES);
    if (!files.length) throw new AttachmentRequestError("Escolha ao menos uma imagem.");
    await assertDailyLimit(service, project.id, MAX_UPLOADS_PER_DAY, files.length);

    const captures = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const name = file.name.replace(/\.[a-z0-9]+$/i, "").replace(/[^\p{L}\p{N} _-]/gu, "").trim().slice(0, 80) || "Print";
      captures.push(await storeCapture(service, project.id, bytes, `print:${name}`));
    }
    return Response.json({ captures });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
