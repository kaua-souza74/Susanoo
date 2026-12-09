// Next can normalize a loopback request URL to localhost internally. Host is
// the actual HTTP authority; forwarded-host is deliberately not trusted here.
export function requestOrigin(request: Request): string | null {
  try {
    const target = new URL(request.url);
    if (!["http:", "https:"].includes(target.protocol)) return null;
    const host = request.headers.get("host");
    if (!host) return target.origin;
    if (!/^(?:[a-z0-9-]+(?:\.[a-z0-9-]+)*|\[[a-f0-9:]+\])(?::\d{1,5})?$/i.test(host)) return null;
    return new URL(`${target.protocol}//${host}`).origin;
  } catch { return null; }
}

export function isSameOriginRequest(request: Request): boolean {
  const expected = requestOrigin(request);
  return expected !== null && request.headers.get("origin") === expected;
}
