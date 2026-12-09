export const CHAT_ATTACHMENT_MAX_BYTES: number;
export const CHAT_ATTACHMENT_MAX_COUNT: number;
export function validateChatAttachmentBytes(bytes: Uint8Array, mimeType: string): boolean;
export function validateChatAttachment(file: File): Promise<string | null>;
export function validateChatAttachmentBatch(files: File[]): Promise<{ valid: boolean; errors: Array<string | null> }>;
