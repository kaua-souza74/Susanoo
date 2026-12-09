const SAFE_HTTP_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const AUTH_TOKEN_GRANTS = new Set(["password", "refresh_token"]);
const AUTH_SESSION_MUTATIONS = new Set(["/auth/v1/logout"]);

export const READ_ONLY_BLOCK_MESSAGE =
  "Esta operação está desativada no desenvolvimento somente leitura.";

function isLoopback(hostname) {
  const normalized = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  return normalized === "localhost" || normalized === "127.0.0.1" || normalized === "::1";
}

function isMercadoPagoHost(hostname) {
  const normalized = String(hostname || "").toLowerCase();
  return normalized.includes("mercadopago") || normalized.includes("mercadolibre");
}

function requestUrl(input, baseUrl) {
  if (input instanceof URL) return new URL(input.href);
  if (input && typeof input === "object" && typeof input.url === "string") {
    return new URL(input.url, baseUrl);
  }
  return new URL(String(input), baseUrl);
}

export function evaluateReadOnlyDevRequest({
  input,
  init,
  baseUrl = "http://127.0.0.1:3000/",
  supabaseUrl,
  server = false,
  enabled = true,
  allowBusinessWrites = false,
}) {
  if (!enabled) return { allowed: true, reason: "mode-disabled" };

  let url;
  try {
    url = requestUrl(input, baseUrl);
  } catch {
    return { allowed: false, reason: "invalid-url" };
  }

  const method = String(init?.method || input?.method || "GET").toUpperCase();
  const isSafeMethod = SAFE_HTTP_METHODS.has(method);

  if (isMercadoPagoHost(url.hostname)) {
    return { allowed: false, reason: "payments-disabled" };
  }

  let configuredSupabaseOrigin = null;
  try {
    configuredSupabaseOrigin = new URL(supabaseUrl).origin;
  } catch {
    // Without a validated Supabase URL, no remote Supabase call is allowed.
  }

  if (configuredSupabaseOrigin && url.origin === configuredSupabaseOrigin) {
    if (isSafeMethod) return { allowed: true, reason: "supabase-read" };

    const grant = url.pathname === "/auth/v1/token"
      ? url.searchParams.get("grant_type")
      : null;
    if (
      method === "POST" &&
      ((grant && AUTH_TOKEN_GRANTS.has(grant)) || AUTH_SESSION_MUTATIONS.has(url.pathname))
    ) {
      return { allowed: true, reason: "explicit-auth-session" };
    }

    if (allowBusinessWrites && /^\/(?:rest|storage|auth)\/v1(?:\/|$)/.test(url.pathname)) {
      return { allowed: true, reason: "functional-supabase-operation" };
    }

    return { allowed: false, reason: "supabase-write" };
  }

  if (isLoopback(url.hostname)) {
    if (server) {
      if (isSafeMethod) return { allowed: true, reason: "loopback-server-read" };
      return { allowed: false, reason: "loopback-server-write" };
    }

    if (url.origin === new URL(baseUrl).origin) {
      if (/^\/api\/mercadopago(?:\/|$)/i.test(url.pathname)) {
        return { allowed: false, reason: "payments-disabled" };
      }
      if (isSafeMethod) return { allowed: true, reason: "same-origin-read" };
      if (
        url.pathname === "/api/admin/session" &&
        (method === "POST" || method === "DELETE")
      ) {
        return { allowed: true, reason: "local-session-cookie" };
      }
      if (allowBusinessWrites && /^\/api\/(?:admin|chat|development|customization|work-items)(?:\/|$)/.test(url.pathname)) {
        return { allowed: true, reason: "functional-app-operation" };
      }
      return { allowed: false, reason: "same-origin-write" };
    }

    if (isSafeMethod) return { allowed: true, reason: "loopback-read" };
    return { allowed: false, reason: "loopback-write" };
  }

  if (isSafeMethod) return { allowed: true, reason: "remote-read" };
  return { allowed: false, reason: "remote-write" };
}

export function createReadOnlyDevFetch(originalFetch, getContext) {
  return async function readOnlyDevFetch(input, init) {
    const context = getContext();
    const decision = evaluateReadOnlyDevRequest({ input, init, ...context });
    if (!decision.allowed) {
      return new Response(
        JSON.stringify({ code: "SUSANOO_DEV_READ_ONLY", message: READ_ONLY_BLOCK_MESSAGE, error: READ_ONLY_BLOCK_MESSAGE }),
        { status: 403, headers: { "content-type": "application/json; charset=utf-8" } },
      );
    }
    return originalFetch(input, init);
  };
}
