import { safeExternalHttpUrl } from "@/lib/external-url";

export function legacyChatImageUrl(value: string): string | null {
  const safeUrl = safeExternalHttpUrl(value);
  const storageOrigin = safeExternalHttpUrl(process.env.NEXT_PUBLIC_SUPABASE_URL);
  if (!safeUrl || !storageOrigin) return null;

  const url = new URL(safeUrl);
  if (
    url.origin !== new URL(storageOrigin).origin ||
    !url.pathname.startsWith("/storage/v1/object/public/chat_attachments/")
  ) return null;

  return safeUrl;
}

export function parseLegacyChatImages(content: string) {
  const inlineImages: { url: string; name: string }[] = [];
  const text = content
    .replace(/\[IMAGE\]\((https?:\/\/[^)]+)\)\|([^\n]+)/g, (full, url, name) => {
      const image = legacyChatImageUrl(url);
      if (!image) return full;
      inlineImages.push({ url: image, name });
      return "";
    })
    .replace(/!\[([^\]]*)\]\((https?:\/\/[^)]+)\)/g, (full, name, url) => {
      const image = legacyChatImageUrl(url);
      if (!image) return full;
      inlineImages.push({ url: image, name: name || "Imagem" });
      return "";
    })
    .trim();
  return { text, inlineImages };
}
