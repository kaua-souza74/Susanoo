import type { SupabaseClient } from "@supabase/supabase-js";
import { validateChatAttachmentBatch } from "./attachment-validation.mjs";

export type SecureAttachment = { id: string; message_id: string; mime_type: string; original_name: string | null; created_at: string; url: string; expires_at: string };
const retryKeys = new WeakMap<File, string>();
const memoryUrlCache = new Map<string, SecureAttachment>();
const sessionCacheIdentity = (token: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)).then(buffer => Array.from(new Uint8Array(buffer), value => value.toString(16).padStart(2, "0")).join(""));

function stableRetryKey(file: File) {
  let key = retryKeys.get(file);
  if (!key) { key = crypto.randomUUID(); retryKeys.set(file, key); }
  return key;
}

async function postJson(url: string, token: string, body: unknown) {
  const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${typeof result.error === "string" ? result.error : "Falha segura ao processar anexo."} (HTTP ${response.status}${typeof result.ref === "string" ? `; referência ${result.ref}` : ""})`);
  return result;
}

function uploadSignedFile(url: string, file: File, signal?: AbortSignal, onProgress?: (loaded: number, total: number) => void) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(new DOMException("Upload cancelado.", "AbortError")); return; }
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    const abort = () => xhr.abort();
    signal?.addEventListener("abort", abort, { once: true });
    xhr.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(event.loaded, event.total); };
    xhr.onerror = () => { signal?.removeEventListener("abort", abort); reject(new Error("Falha de rede ao transferir o arquivo.")); };
    xhr.onabort = () => { signal?.removeEventListener("abort", abort); reject(new DOMException("Upload cancelado.", "AbortError")); };
    xhr.onload = () => {
      signal?.removeEventListener("abort", abort);
      if (xhr.status < 200 || xhr.status >= 300) return reject(new Error(`Storage recusou o upload (${xhr.status}).`));
      resolve();
    };
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", file, file.name);
    if (signal?.aborted) xhr.abort();
    else xhr.send(form);
  });
}

export async function uploadPrivateMessageAttachments(
  client: SupabaseClient,
  token: string,
  messageId: string,
  files: File[],
  options: { signal?: AbortSignal; onProgress?: (fileIndex: number, loaded: number, total: number) => void } = {},
) {
  if (files.length > 4) throw new Error("Até quatro imagens por mensagem.");
  const completed: SecureAttachment[] = [];
  for (const file of files) {
    const idempotencyKey = stableRetryKey(file);
    const prepared = await postJson("/api/chat/attachments/prepare", token, {
      message_id: messageId, idempotency_key: idempotencyKey,
      name: file.name, mime_type: file.type, size_bytes: file.size,
    });
    let uploadError: Error | null = null;
    try {
      await uploadSignedFile(prepared.signed_url, file, options.signal, (loaded, total) => options.onProgress?.(files.indexOf(file), loaded, total));
    } catch (error) { uploadError = error instanceof Error ? error : new Error("Falha de upload."); }
    let attachment;
    if (uploadError) {
      try { ({ attachment } = await postJson("/api/chat/attachments/finalize", token, { idempotency_key: idempotencyKey })); }
      catch { throw new Error(`${file.name}: ${uploadError.message}`); }
    } else {
      ({ attachment } = await postJson("/api/chat/attachments/finalize", token, { idempotency_key: idempotencyKey }));
    }
    const { urls } = await postJson("/api/chat/attachments/urls", token, { attachment_ids: [attachment.id] });
    if (!urls?.[0]?.url) throw new Error(`${file.name}: não foi possível obter URL privada.`);
    const result: SecureAttachment = { ...urls[0], url: urls[0].url, expires_at: urls[0].expires_at };
    memoryUrlCache.set(`${await sessionCacheIdentity(token)}:${attachment.id}`, result);
    completed.push(result);
  }
  return completed;
}

export async function getPrivateAttachmentUrls(token: string, ids: string[]) {
  const identity = await sessionCacheIdentity(token);
  const now = Date.now();
  const result: SecureAttachment[] = [];
  const missing: string[] = [];
  for (const id of ids) {
    const cached = memoryUrlCache.get(`${identity}:${id}`);
    if (cached && new Date(cached.expires_at).getTime() > now + 30_000) result.push(cached);
    else missing.push(id);
  }
  for (let offset = 0; offset < missing.length; offset += 50) {
    const batch = await postJson("/api/chat/attachments/urls", token, { attachment_ids: missing.slice(offset, offset + 50) });
    for (const item of batch.urls as SecureAttachment[]) {
      memoryUrlCache.set(`${identity}:${item.id}`, item);
      result.push(item);
    }
  }
  return result;
}

export async function deleteMessageWithPrivateAttachments(token: string, messageId: string) {
  return postJson("/api/chat/attachments/delete-message", token, { message_id: messageId });
}

export async function createMessageWithPrivateAttachments(
  client: SupabaseClient,
  message: Record<string, unknown>,
  files: File[],
  options: { signal?: AbortSignal; onProgress?: (fileIndex: number, loaded: number, total: number) => void } = {},
) {
  const { data: sessionData, error: sessionError } = await client.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionError || !token) throw new Error("Sua sessão expirou. Entre novamente antes de enviar.");
  if (files.length) {
    const validation = await validateChatAttachmentBatch(files);
    if (!validation.valid) throw new Error(validation.errors.find(Boolean) || "Anexo inválido.");
    const response = await fetch("/api/chat/attachments/status", {
      headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: options.signal,
    });
    const readiness = await response.json().catch(() => null);
    if (!response.ok || readiness?.ready !== true) throw new Error(readiness?.error || "Não foi possível verificar o envio de imagens. Nenhuma mensagem foi enviada.");
  }
  const { data: created, error: insertError } = await client.from("messages").insert(message).select().single();
  if (insertError || !created) throw new Error(insertError?.message || "Não foi possível salvar a mensagem.");
  try {
    const attachments = files.length ? await uploadPrivateMessageAttachments(client, token, created.id, files, options) : [];
    return { message: created, attachments };
  } catch (uploadError) {
    try {
      await deleteMessageWithPrivateAttachments(token, created.id);
    } catch (cleanupError) {
      console.error("Message compensation request failed", { messageId: created.id, reason: cleanupError instanceof Error ? cleanupError.message : "Falha ao limpar mensagem pendente." });
      throw new Error(`${uploadError instanceof Error ? uploadError.message : "Falha ao enviar anexo."} A mensagem ficou pendente de limpeza; referência ${created.id}.`);
    }
    throw uploadError;
  }
}

export async function loadMessageAttachments(client: SupabaseClient, messages: Array<{ id: string }>) {
  const ids = messages.map(message => message.id);
  if (!ids.length) return new Map<string, SecureAttachment[]>();
  const { data: { session }, error: sessionError } = await client.auth.getSession();
  if (sessionError || !session?.access_token) throw new Error("Sua sessão expirou ao carregar anexos.");
  const { data: metadata, error } = await client.from("message_attachments").select("id,message_id").in("message_id", ids);
  if (error) {
    // Text-only chats remain readable during the coordinated schema cutover.
    // Permission/network errors and missing unrelated relations never fall back.
    if (["42P01", "PGRST205"].includes(error.code) && /message_attachments/i.test(`${error.message} ${error.details ?? ""}`)) return new Map<string, SecureAttachment[]>();
    throw new Error(`Não foi possível carregar metadados dos anexos: ${error.message}`);
  }
  if (!metadata?.length) return new Map<string, SecureAttachment[]>();
  const signed = await getPrivateAttachmentUrls(session.access_token, metadata.map(item => item.id));
  const byId = new Map(signed.map(item => [item.id, item]));
  const byMessage = new Map<string, SecureAttachment[]>();
  for (const row of metadata) {
    const attachment = byId.get(row.id);
    if (!attachment) continue;
    byMessage.set(row.message_id, [...(byMessage.get(row.message_id) ?? []), attachment]);
  }
  return byMessage;
}
