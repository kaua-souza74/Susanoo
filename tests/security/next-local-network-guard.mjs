import http from "node:http";
import https from "node:https";
import net from "node:net";
import tls from "node:tls";

export const LAB_API_ORIGIN = "http://127.0.0.1:56431";
export const NEXT_ORIGIN = "http://127.0.0.1:3001";
export const BROWSER_PROXY_ORIGIN = "http://127.0.0.1:3002";
const ALLOWED_HTTP_ORIGINS = new Set([
  LAB_API_ORIGIN,
  "http://localhost:56431",
  "http://[::1]:56431",
  NEXT_ORIGIN,
  "http://localhost:3001",
  "http://[::1]:3001",
]);
const ALLOWED_NODE_HTTP_ORIGINS = new Set([...ALLOWED_HTTP_ORIGINS, BROWSER_PROXY_ORIGIN]);
const ALLOWED_SOCKET_TARGETS = new Set([
  "127.0.0.1:56431", "localhost:56431", "[::1]:56431",
  "127.0.0.1:3001", "localhost:3001", "[::1]:3001",
  "127.0.0.1:3002", "localhost:3002",
]);
let installed = false;

export function assertLocalLabUrl(value, label = "URL") {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error(`${label} is missing or invalid`); }
  if (!ALLOWED_HTTP_ORIGINS.has(parsed.origin) || parsed.username || parsed.password) {
    throw new Error(`${label} is outside the local test allowlist`);
  }
  return parsed;
}
export function isAllowedBrowserTarget(value) {
  try {
    const target = new URL(value);
    if (target.protocol === "ws:") {
      return target.username === "" && target.password === "" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname) && target.port === "3001";
    }
    assertLocalLabUrl(target.href, "browser request");
    return true;
  } catch { return false; }
}

export function assertLocalRuntimeEnvironment(env = process.env) {
  if (env.NODE_ENV !== "development" || env.VERCEL_ENV !== "development") throw new Error("Local runtime mode is not pinned");
  if (env.NEXT_PUBLIC_SUPABASE_URL !== LAB_API_ORIGIN) throw new Error("Supabase API is not pinned to the authorized local lab");
  if (!env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Local Supabase keys are unavailable");
  if (env.MERCADO_PAGO_SANDBOX !== "false") throw new Error("Mercado Pago is not disabled for local testing");
  for (const key of [
    "SUPABASE_SECRET_KEY", "MERCADO_PAGO_ORDERS_ACCESS_TOKEN", "MERCADO_PAGO_ORDERS_WEBHOOK_SECRET",
    "MERCADO_PAGO_ORDERS_APPLICATION_ID", "NEXT_PUBLIC_MERCADO_PAGO_ORDERS_PUBLIC_KEY", "VERCEL_TOKEN",
    "NEXT_PUBLIC_GEMINI_API_KEY", "GOOGLE_GENERATIVE_AI_API_KEY", "MERCADO_PAGO_ACCESS_TOKEN",
  ]) {
    if (env[key]) throw new Error(`${key} must be unset in the local runtime`);
  }
}

function assertAllowedHttpTarget(target) {
  if (!(target instanceof URL) || !ALLOWED_NODE_HTTP_ORIGINS.has(target.origin) || target.username || target.password) {
    throw new Error("Local network guard blocked a non-lab HTTP request");
  }
}

function targetFromHttpArgs(args) {
  const first = args[0];
  if (typeof first === "string" || first instanceof URL) return new URL(first);
  if (first && typeof first === "object") {
    if (first.socketPath) throw new Error("Local network guard blocked an uninspectable socket");
    const protocol = first.protocol || "http:";
    const hostname = first.hostname || first.host;
    const port = first.port ? `:${first.port}` : "";
    if (!hostname) throw new Error("Local network guard blocked an uninspectable request");
    return new URL(`${protocol}//${hostname}${port}/`);
  }
  throw new Error("Local network guard blocked an uninspectable request");
}

export function isAllowedServerSocket(hostValue, portValue) {
  const host = String(hostValue || "localhost").toLowerCase();
  const port = Number(portValue);
  const target = host.includes(":") && !host.startsWith("[") ? `[${host}]:${port}` : `${host}:${port}`;
  const loopback = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host);
  const osEphemeralLoopback = loopback && Number.isInteger(port) && port >= 49152 && port <= 65535;
  return ALLOWED_SOCKET_TARGETS.has(target) || osEphemeralLoopback;
}

function assertAllowedSocket(options) {
  if (typeof options === "string") throw new Error("Local network guard blocked an uninspectable socket");
  if (!options || options.socketPath) throw new Error("Local network guard blocked an uninspectable socket");
  if (!isAllowedServerSocket(options.host || options.hostname || "localhost", options.port)) {
    throw new Error("Local network guard blocked a non-lab socket");
  }
}

export function installLocalNetworkGuard() {
  if (installed) return;
  installed = true;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = function guardedFetch(input, init) {
    const raw = input instanceof Request ? input.url : input instanceof URL ? input.href : String(input);
    assertAllowedHttpTarget(new URL(raw));
    return originalFetch.call(this, input, init);
  };

  for (const client of [http, https]) {
    for (const method of ["request", "get"]) {
      const original = client[method];
      client[method] = function guardedRequest(...args) {
        assertAllowedHttpTarget(targetFromHttpArgs(args));
        return original.apply(this, args);
      };
    }
  }

  for (const method of ["connect", "createConnection"]) {
    const original = net[method];
    net[method] = function guardedSocket(...args) {
      const first = args[0];
      const options = typeof first === "object" ? first : {
        port: first,
        host: typeof args[1] === "string" ? args[1] : args[1]?.host || args[1]?.hostname || "localhost",
      };
      assertAllowedSocket(options);
      return original.apply(this, args);
    };
  }

  tls.connect = function guardedTls(...args) {
    const options = typeof args[0] === "object" ? args[0] : args[1];
    assertAllowedSocket(options);
    throw new Error("Local network guard blocks TLS for this HTTP-only laboratory");
  };

  if (typeof globalThis.WebSocket === "function") {
    const OriginalWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = class GuardedWebSocket extends OriginalWebSocket {
      constructor(url, protocols) {
        const parsed = new URL(url);
        if (parsed.protocol !== "ws:" || !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) || parsed.port !== "3001") {
          throw new Error("Local network guard blocked a non-local WebSocket");
        }
        super(url, protocols);
      }
    };
  }
}
