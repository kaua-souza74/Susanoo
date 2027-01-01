import "server-only";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { isUserAdmin } from "@/lib/admin/access";
import { hasSecondFactor } from "@/lib/admin/mfa";
import { validateChatAttachmentBytes } from "@/lib/chat/attachment-validation.mjs";
import { CHAT_ATTACHMENT_BUCKET } from "./attachments-constants";
import { adminMayReadChat, adminMayReadProject, openSupportCalls } from "./support-access";

export { CHAT_ATTACHMENT_BUCKET };
export const CHAT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
const MIME_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AttachmentRequestError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

export function getAttachmentServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Private attachment service is not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function authenticateAttachmentRequest(request: Request): Promise<{ user: User; token: string; service: SupabaseClient }> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!token || !url || !anonKey) throw new AttachmentRequestError("Autenticação necessária.", 401);
  const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user) throw new AttachmentRequestError("Sessão inválida.", 401);
  if (data.user.is_anonymous) throw new AttachmentRequestError("Uma conta autenticada é necessária.", 401);
  // Contas de admin têm acesso ampliado por estas rotas: só valem com a verificação em duas etapas.
  if (isUserAdmin(data.user) && !hasSecondFactor(token)) throw new AttachmentRequestError("Confirme a verificação em duas etapas no painel administrativo.", 403);
  return { user: data.user, token, service: getAttachmentServiceClient() };
}

export async function assertMessageAccess(service: SupabaseClient, user: User, messageId: string) {
  if (!UUID.test(messageId)) throw new AttachmentRequestError("Mensagem inválida.");
  const { data: message, error } = await service.from("messages").select("id,user_id,chat_id,project_id").eq("id", messageId).maybeSingle();
  if (error) throw new Error(`Could not load message authorization context: ${error.message}`);
  if (!message || Boolean(message.chat_id) === Boolean(message.project_id)) throw new AttachmentRequestError("Mensagem indisponível.", 404);
  const admin = isUserAdmin(user);
  const calls = admin ? await openSupportCalls(service) : [];
  if (message.chat_id) {
    const { data: chat, error: chatError } = await service.from("chats").select("id,type,user_id,participants").eq("id", message.chat_id).maybeSingle();
    if (chatError) throw new Error(`Could not load chat authorization context: ${chatError.message}`);
    const members = Array.isArray(chat?.participants) ? chat.participants : [];
    if (!chat || !(members.includes(user.id) || chat.user_id === user.id || (admin && adminMayReadChat(chat, user.id, calls)))) {
      throw new AttachmentRequestError("Sem acesso a esta conversa.", 403);
    }
  } else {
    const { data: project, error: projectError } = await service.from("projects").select("id,client_id,developer_id").eq("id", message.project_id).maybeSingle();
    if (projectError) throw new Error(`Could not load project authorization context: ${projectError.message}`);
    if (!project || (project.client_id !== user.id && project.developer_id !== user.id && !(admin && adminMayReadProject(project, user.id, calls)))) {
      throw new AttachmentRequestError("Sem acesso a este projeto.", 403);
    }
  }
  return message;
}

export async function assertMessagesAccess(service: SupabaseClient, user: User, messageIds: string[]) {
  if (messageIds.some(id => !UUID.test(id))) throw new AttachmentRequestError("Mensagem inválida.");
  const { data: messages, error } = await service.from("messages").select("id,user_id,chat_id,project_id").in("id", messageIds);
  if (error) throw new Error(`Could not load message authorization batch: ${error.message}`);
  if (!messages || messages.length !== new Set(messageIds).size) throw new AttachmentRequestError("Anexo indisponível.", 404);
  const invalidContext = messages.some(message => Boolean(message.chat_id) === Boolean(message.project_id));
  if (invalidContext) throw new AttachmentRequestError("Anexo indisponível.", 404);
  const admin = isUserAdmin(user);
  const calls = admin ? await openSupportCalls(service) : [];
  const chatIds = messages.flatMap(message => message.chat_id ? [message.chat_id] : []);
  const projectIds = messages.flatMap(message => message.project_id ? [message.project_id] : []);
  const [chatsResult, projectsResult] = await Promise.all([
    chatIds.length ? service.from("chats").select("id,type,user_id,participants").in("id", chatIds) : Promise.resolve({ data: [], error: null }),
    projectIds.length ? service.from("projects").select("id,client_id,developer_id").in("id", projectIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (chatsResult.error) throw new Error(`Could not load chat authorization batch: ${chatsResult.error.message}`);
  if (projectsResult.error) throw new Error(`Could not load project authorization batch: ${projectsResult.error.message}`);
  const chats = new Map((chatsResult.data ?? []).map(chat => [chat.id, chat]));
  const projects = new Map((projectsResult.data ?? []).map(project => [project.id, project]));
  for (const message of messages) {
    if (message.chat_id) {
      const chat = chats.get(message.chat_id);
      const members = Array.isArray(chat?.participants) ? chat.participants : [];
      if (!chat || !(members.includes(user.id) || chat.user_id === user.id || (admin && adminMayReadChat(chat, user.id, calls)))) throw new AttachmentRequestError("Sem acesso a este anexo.", 403);
    } else {
      const project = projects.get(message.project_id);
      if (!project || (project.client_id !== user.id && project.developer_id !== user.id && !(admin && adminMayReadProject(project, user.id, calls)))) throw new AttachmentRequestError("Sem acesso a este anexo.", 403);
    }
  }
  return messages;
}

export function validateDeclaredFile(name: unknown, mime: unknown, size: unknown) {
  if (typeof name !== "string" || name.length > 255 || /[\\/]/.test(name) || name.includes("..")) throw new AttachmentRequestError("Nome de arquivo inválido.");
  if (typeof mime !== "string" || !MIME_EXT[mime]) throw new AttachmentRequestError("Formato não permitido.");
  if (!Number.isSafeInteger(size) || Number(size) < 1 || Number(size) > CHAT_ATTACHMENT_MAX_BYTES) throw new AttachmentRequestError("O limite é 5 MiB por imagem.");
  const ext = name.split(".").pop()?.toLowerCase();
  const expected = MIME_EXT[mime];
  if (!(expected === "jpg" ? ext === "jpg" || ext === "jpeg" : ext === expected)) throw new AttachmentRequestError("Extensão incompatível com o formato.");
  return { mimeType: mime, sizeBytes: Number(size), extension: expected };
}

export function validateImageMagic(bytes: Uint8Array, mime: string) {
  return validateChatAttachmentBytes(bytes, mime);
}

export function attachmentErrorResponse(error: unknown) {
  if (error instanceof AttachmentRequestError) return Response.json({ error: error.message }, { status: error.status });
  const ref = crypto.randomUUID();
  console.error("Private attachment request failed", { ref, error });
  return Response.json({ error: "Não foi possível processar o anexo.", ref }, { status: 500 });
}
