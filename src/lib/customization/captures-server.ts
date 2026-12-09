import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isUserAdmin } from "@/lib/admin/access";
import { AttachmentRequestError } from "@/lib/chat/attachments-server";

export const CUSTOMIZATION_BUCKET = "customization_files";
export const MAX_CAPTURE_BYTES = 20 * 1024 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CaptureProject = { id: string; client_id: string; developer_id: string | null; description: string | null; deploy_url: string | null };

export async function loadProjectForCapture(service: SupabaseClient, user: User, projectId: unknown): Promise<CaptureProject> {
  if (typeof projectId !== "string" || !UUID.test(projectId)) throw new AttachmentRequestError("Projeto inválido.");
  const { data: project } = await service.from("projects").select("id, client_id, developer_id, description, deploy_url").eq("id", projectId).maybeSingle();
  if (!project) throw new AttachmentRequestError("Projeto não encontrado.", 404);
  if (project.client_id !== user.id && project.developer_id !== user.id && !isUserAdmin(user)) throw new AttachmentRequestError("Sem acesso a este projeto.", 403);
  return project as CaptureProject;
}

export async function assertDailyLimit(service: SupabaseClient, projectId: string, limit: number, adding = 1) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await service.from("customization_captures").select("id", { count: "exact", head: true }).eq("project_id", projectId).gte("created_at", since);
  if ((count ?? 0) + adding > limit) throw new AttachmentRequestError("Limite de capturas de hoje atingido. Tente amanhã.", 429);
}

/** Identifica PNG, JPEG ou WebP pelos primeiros bytes (não confia na extensão). */
export function sniffImage(bytes: Uint8Array): { ext: string; mime: string } | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { ext: "png", mime: "image/png" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { ext: "jpg", mime: "image/jpeg" };
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return { ext: "webp", mime: "image/webp" };
  return null;
}

/** Guarda a imagem no bucket privado e registra a captura. `label` começa com "print:" quando não é um endereço de site. */
export async function storeCapture(service: SupabaseClient, projectId: string, bytes: Uint8Array, label: string, size?: { width?: number | null; height?: number | null }) {
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_CAPTURE_BYTES) throw new AttachmentRequestError("Imagem vazia ou maior que 20 MB.");
  const kind = sniffImage(bytes);
  if (!kind) throw new AttachmentRequestError("Envie imagens PNG, JPG ou WebP.");
  const path = `${projectId}/captures/${randomUUID()}.${kind.ext}`;
  const { error: uploadError } = await service.storage.from(CUSTOMIZATION_BUCKET).upload(path, bytes, { contentType: kind.mime, upsert: false });
  if (uploadError) throw new Error(`Capture upload failed: ${uploadError.message}`);
  const { data, error } = await service.from("customization_captures").insert({
    project_id: projectId, page_url: label.slice(0, 500), image_path: path, width: size?.width ?? null, height: size?.height ?? null,
  }).select("*").single();
  if (error) throw new Error(`Capture insert failed: ${error.message}`);
  return data;
}

export function templateIdOf(description: string | null) {
  return /Origem: marketplace_template:([0-9a-f-]{36})\./i.exec(description ?? "")?.[1] ?? null;
}

/** Só aceita imagens do próprio bucket público da Susanoo, para não baixar URLs arbitrárias. */
export function isOwnPublicAsset(value: unknown): value is string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (typeof value !== "string" || !base) return false;
  try {
    const url = new URL(value);
    const origin = new URL(base).origin;
    return url.origin === origin && url.pathname.startsWith("/storage/v1/object/public/");
  } catch { return false; }
}
