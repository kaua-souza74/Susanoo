import { AttachmentRequestError, attachmentErrorResponse, authenticateAttachmentRequest } from "@/lib/chat/attachments-server";
import { fetchPublicUrl } from "@/lib/safe-fetch";
import { assertDailyLimit, isOwnPublicAsset, loadProjectForCapture, MAX_CAPTURE_BYTES, storeCapture, templateIdOf } from "@/lib/customization/captures-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_CAPTURES_PER_DAY = 5;

function publicHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(url.hostname)) return null;
    return url.toString();
  } catch { return null; }
}

async function download(url: string) {
  const res = await fetchPublicUrl(url, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!res?.ok) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  return bytes.byteLength > MAX_CAPTURE_BYTES ? null : bytes;
}

/**
 * Prepara as imagens que o cliente vai marcar.
 * 1. Site no ar ou demo do template: tira um print da página inteira.
 * 2. Sem endereço (projeto só em zip): usa as imagens do template como páginas.
 * A origem sempre vem do banco, nunca do navegador.
 */
export async function POST(request: Request) {
  try {
    const { user, service } = await authenticateAttachmentRequest(request);
    const body = await request.json().catch(() => ({}));
    const project = await loadProjectForCapture(service, user, body?.project_id);

    const templateId = templateIdOf(project.description);
    const template = templateId
      ? (await service.from("marketplace_templates").select("demo_url, cover_images").eq("id", templateId).maybeSingle()).data
      : null;
    const pageUrl = publicHttpsUrl(project.deploy_url) ?? publicHttpsUrl(template?.demo_url);

    if (!pageUrl) {
      const covers = ((template?.cover_images ?? []) as unknown[]).filter(isOwnPublicAsset).slice(0, 8);
      if (!covers.length) throw new AttachmentRequestError("Este site não está publicado e o template não tem imagens. Envie prints das páginas para começar.", 409);
      await assertDailyLimit(service, project.id, MAX_CAPTURES_PER_DAY + 8, covers.length);
      const captures = [];
      for (const [i, cover] of covers.entries()) {
        const bytes = await download(cover);
        if (!bytes) continue;
        captures.push(await storeCapture(service, project.id, bytes, `print:Imagem ${i + 1} do template`));
      }
      if (!captures.length) throw new AttachmentRequestError("Não conseguimos carregar as imagens do template. Envie prints das páginas.", 502);
      return Response.json({ captures });
    }

    await assertDailyLimit(service, project.id, MAX_CAPTURES_PER_DAY);
    const api = new URL("https://api.microlink.io/");
    api.searchParams.set("url", pageUrl);
    api.searchParams.set("screenshot", "true");
    api.searchParams.set("screenshot.fullPage", "true");
    api.searchParams.set("screenshot.type", "jpeg");
    api.searchParams.set("viewport.width", "1440");
    api.searchParams.set("viewport.height", "900");
    api.searchParams.set("waitForTimeout", "1500");
    api.searchParams.set("meta", "false");
    const headers: Record<string, string> = {};
    if (process.env.MICROLINK_API_KEY) headers["x-api-key"] = process.env.MICROLINK_API_KEY;

    const shot = await fetch(api, { headers, signal: AbortSignal.timeout(45_000) });
    const shotJson = await shot.json().catch(() => null) as { status?: string; data?: { screenshot?: { url?: string; width?: number; height?: number } } } | null;
    const imageUrl = publicHttpsUrl(shotJson?.data?.screenshot?.url);
    if (!shot.ok || shotJson?.status !== "success" || !imageUrl) {
      console.error("Customization capture failed", { status: shot.status, projectId: project.id });
      throw new AttachmentRequestError("Não conseguimos capturar a página agora. Tente de novo ou envie prints.", 502);
    }
    const bytes = await download(imageUrl);
    if (!bytes) throw new AttachmentRequestError("A captura veio inválida. Tente de novo.", 502);
    const capture = await storeCapture(service, project.id, bytes, pageUrl, shotJson.data?.screenshot);
    return Response.json({ captures: [capture] });
  } catch (error) {
    return attachmentErrorResponse(error);
  }
}
