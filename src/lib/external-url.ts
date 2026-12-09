export function safeExternalHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const candidate = value.trim();
  if (!/^https?:\/\//i.test(candidate) || /[\\\s\p{Cc}]/u.test(candidate)) {
    return null;
  }

  try {
    const url = new URL(candidate);
    return url.hostname && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
