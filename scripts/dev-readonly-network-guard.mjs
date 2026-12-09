import http from "node:http";
import https from "node:https";
import { createReadOnlyDevFetch, evaluateReadOnlyDevRequest } from "../src/lib/dev-read-only-policy.mjs";

const enabled =
  process.env.NODE_ENV === "development" &&
  process.env.SUSANOO_DEV_READ_ONLY === "true";

function contextFor(url) {
  return {
    baseUrl: url || "http://127.0.0.1:3000/",
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    server: true,
    enabled,
    allowBusinessWrites: enabled && process.env.SUSANOO_DEV_BUSINESS_WRITES === "true",
  };
}

function urlFromRequestArgs(args, protocol) {
  const first = args[0];
  const options = first && typeof first === "object" && !(first instanceof URL)
    ? first
    : args[1] && typeof args[1] === "object"
      ? args[1]
      : {};

  let url;
  if (first instanceof URL) {
    url = new URL(first.href);
  } else if (typeof first === "string" && /^[a-z][a-z\d+.-]*:\/\//i.test(first)) {
    url = new URL(first);
  } else {
    const hostname = options.hostname || options.host || "localhost";
    const pathname = options.path || "/";
    url = new URL(pathname, `${options.protocol || protocol}//${hostname}`);
  }

  return { url, method: options.method || "GET" };
}

function assertAllowedRequest(args, protocol) {
  const { url, method } = urlFromRequestArgs(args, protocol);
  const decision = evaluateReadOnlyDevRequest({
    input: url,
    init: { method },
    ...contextFor("http://127.0.0.1:3000/"),
  });
  if (!decision.allowed) {
    throw new Error("Read-only development mode blocked an outbound write or payment request.");
  }
}

function guardClient(client, protocol) {
  for (const methodName of ["request", "get"]) {
    const original = client[methodName];
    client[methodName] = function guardedRequest(...args) {
      assertAllowedRequest(args, protocol);
      return Reflect.apply(original, this, args);
    };
  }
}

export function installReadOnlyDevNetworkGuard() {
  if (!enabled) return false;
  const originalFetch = globalThis.fetch.bind(globalThis);
  globalThis.fetch = createReadOnlyDevFetch(originalFetch, () => contextFor("http://127.0.0.1:3000/"));
  guardClient(http, "http:");
  guardClient(https, "https:");
  return true;
}

if (enabled) installReadOnlyDevNetworkGuard();
