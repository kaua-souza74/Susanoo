export const CHAT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const CHAT_ATTACHMENT_MAX_COUNT = 4;

const allowed = new Map([
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
]);

export function validateChatAttachmentBytes(bytes, mimeType) {
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => bytes[index] === byte);
  const webp = String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  return (mimeType === "image/jpeg" && jpeg) || (mimeType === "image/png" && png) || (mimeType === "image/webp" && webp);
}

/** @param {{name: string, type: string, size: number, slice(start?: number, end?: number): Blob}} file */
export async function validateChatAttachment(file) {
  if (file.size > CHAT_ATTACHMENT_MAX_BYTES) return "Cada imagem pode ter no máximo 5 MB.";
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const expectedType = allowed.get(extension);
  if (!expectedType || file.type !== expectedType) return "Use uma imagem JPEG, PNG ou WebP com extensão e MIME correspondentes.";

  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!validateChatAttachmentBytes(bytes, expectedType)) {
    return "O conteúdo do arquivo não corresponde ao tipo declarado.";
  }
  return null;
}

/** @param {Array<{name: string, type: string, size: number, slice(start?: number, end?: number): Blob}>} files */
export async function validateChatAttachmentBatch(files) {
  if (files.length > CHAT_ATTACHMENT_MAX_COUNT) return { valid: false, errors: ["Até 4 imagens por mensagem."] };
  const errors = await Promise.all(files.map(validateChatAttachment));
  return { valid: errors.every((error) => error === null), errors };
}
