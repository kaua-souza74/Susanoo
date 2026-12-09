import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createReadOnlyDevFetch, evaluateReadOnlyDevRequest } from "../../src/lib/dev-read-only-policy.mjs";
import {
  assertSafeNextDevArguments,
  buildSafeDevEnvironment,
  getSupabaseEnvironmentOverrides,
  validateConfiguredSupabase,
  verifyPublishableKeyForProject,
} from "../../scripts/dev-readonly.mjs";

const SUPABASE_URL = "https://dgbubqnzzttdkmlnifsa.supabase.co";
const SUPABASE_KEY = "sb_publishable_synthetic_test_key";

const browserRequest = (url, method = "GET") => evaluateReadOnlyDevRequest({
  input: url,
  init: { method },
  baseUrl: "http://127.0.0.1:3000/",
  supabaseUrl: SUPABASE_URL,
  server: false,
  enabled: true,
});

test("safe dev keeps the Supabase private key server-only and masks payment credentials", () => {
  const env = buildSafeDevEnvironment({
    SUPABASE_SECRET_KEY: "synthetic-server-only-secret",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-service-role",
    MERCADO_PAGO_ACCESS_TOKEN: "synthetic-live-token",
    MERCADO_PAGO_ORDERS_ACCESS_TOKEN: "synthetic-orders-token",
    MERCADO_PAGO_ORDERS_WEBHOOK_SECRET: "synthetic-webhook-secret",
    NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY: "synthetic-public-payment-key",
    NEXT_PUBLIC_GEMINI_API_KEY: "synthetic-public-ai-key",
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  }, "file:///workspace/network-guard.mjs");

  assert.equal(env.SUSANOO_DEV_READ_ONLY, "true");
  assert.equal(env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY, "true");
  assert.equal(env.SUSANOO_DEV_BUSINESS_WRITES, "true");
  assert.equal(env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES, "true");
  assert.equal(env.SUPABASE_SECRET_KEY, "synthetic-server-only-secret");
  assert.equal(env.SUPABASE_SERVICE_ROLE_KEY, "synthetic-service-role");
  assert.equal(env.MERCADO_PAGO_ACCESS_TOKEN, "SUSANOO_DEV_FEATURE_DISABLED");
  assert.equal(env.MERCADO_PAGO_ORDERS_ACCESS_TOKEN, "SUSANOO_DEV_FEATURE_DISABLED");
  assert.equal(env.MERCADO_PAGO_ORDERS_WEBHOOK_SECRET, "SUSANOO_DEV_FEATURE_DISABLED");
  assert.equal(env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY, "SUSANOO_DEV_FEATURE_DISABLED");
  assert.equal(env.NEXT_PUBLIC_GEMINI_API_KEY, "SUSANOO_DEV_FEATURE_DISABLED");
  assert.equal(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_KEY);
  assert.equal(env.NODE_OPTIONS, "--import=file:///workspace/network-guard.mjs");
  assert.equal(env.NEXT_PUBLIC_SUPABASE_SECRET_KEY, undefined);
});

test("normal dev fixes the Next directory, host and port and has no migration hooks", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
  const launcher = await readFile(new URL("../../scripts/dev-readonly.mjs", import.meta.url), "utf8");
  assert.equal(packageJson.scripts.dev, "node --use-system-ca scripts/dev-readonly.mjs");
  assert.doesNotMatch(launcher, /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']0/);
  assert.equal(packageJson.scripts["dev:local"], "node tests/security/run-work-items-local.mjs");
  assert.equal(packageJson.scripts["test:work-items:http:local"], "node tests/security/run-work-items-local.mjs --run-http-tests");
  assert.equal(packageJson.scripts.predev, undefined);
  assert.equal(packageJson.scripts.postdev, undefined);
  assert.match(launcher, /\[nextPath, "dev", "--hostname", "127\.0\.0\.1", "--port", "3000"/);
  assert.doesNotMatch(launcher, /db\s+push|db\s+reset|migration\s+up|seed|TRUNCATE|DROP\s+DATABASE/i);
  assert.doesNotThrow(() => assertSafeNextDevArguments([]));
  assert.doesNotThrow(() => assertSafeNextDevArguments(["--webpack"]));
  assert.throws(() => assertSafeNextDevArguments(["--hostname=0.0.0.0"]), /argumentos adicionais/);
  assert.throws(() => assertSafeNextDevArguments(["--port", "3001"]), /argumentos adicionais/);
  assert.throws(() => assertSafeNextDevArguments(["..\\other-app"]), /argumentos adicionais/);
});

test("configured Supabase URL is pinned to the expected project ref", () => {
  assert.equal(validateConfiguredSupabase({
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  }).hostname, "dgbubqnzzttdkmlnifsa.supabase.co");

  assert.throws(() => validateConfiguredSupabase({
    NEXT_PUBLIC_SUPABASE_URL: "https://another-project.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  }), /URL do Supabase/);
  assert.throws(() => validateConfiguredSupabase({
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "eyJhbGciOi...",
  }), /chave pública/);
});

test("preflight identifies inherited Supabase overrides by name without reading out values", () => {
  assert.deepEqual(getSupabaseEnvironmentOverrides({
    NEXT_PUBLIC_SUPABASE_URL: "https://override.example",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic-key",
    SUPABASE_SECRET_KEY: "synthetic-secret",
  }), ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]);
  assert.deepEqual(getSupabaseEnvironmentOverrides({}), []);
});

test("publishable preflight queries only projects metadata with apikey and no Authorization header", async () => {
  let captured;
  await verifyPublishableKeyForProject({
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-legacy-anon",
    SUPABASE_SECRET_KEY: "synthetic-server-secret",
  }, async (url, init) => {
    captured = { url: String(url), init };
    return new Response("[]", {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" },
    });
  });
  const probe = new URL(captured.url);
  assert.equal(probe.origin, SUPABASE_URL);
  assert.equal(probe.pathname, "/rest/v1/projects");
  assert.equal(probe.searchParams.get("select"), "id");
  assert.equal(probe.searchParams.get("limit"), "0");
  assert.equal(captured.init.method, "GET");
  assert.equal(captured.init.headers.apikey, SUPABASE_KEY);
  assert.equal(captured.init.headers.accept, "application/json");
  assert.equal("authorization" in captured.init.headers, false);

  await assert.rejects(verifyPublishableKeyForProject({
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  }, async () => new Response("", {
    status: 401,
    headers: { "sb-error-code": "UNAUTHORIZED_MISSING_API_KEY" },
  })), (error) => error.message.includes("HTTP 401; código UNAUTHORIZED_MISSING_API_KEY")
    && error.message.includes("grant SELECT de anon")
    && error.message.includes("não prova, isoladamente"));
  await assert.rejects(verifyPublishableKeyForProject({
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "synthetic-legacy-anon",
    SUPABASE_SECRET_KEY: "synthetic-server-secret",
  }, async () => new Response("", {
    status: 401,
    headers: { "sb-error-code": "UNAUTHORIZED_INVALID_API_KEY_TYPE" },
  })), (error) => error.message.includes("HTTP 401; código UNAUTHORIZED_INVALID_API_KEY_TYPE")
    && error.message.includes("tipo de chave")
    && error.message.includes("policy RLS"));
});

test("projects probe requires an empty JSON array and never exposes a returned row", async () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  };
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response('[{"id":"synthetic-row-id"}]', {
      status: 200,
      headers: { "content-type": "application/json" },
    })),
    (error) => error.message.includes("lista JSON vazia") && !error.message.includes("synthetic-row-id"),
  );
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response("not-json", {
      status: 200,
      headers: { "content-type": "application/json" },
    })),
    /JSON inválido/,
  );
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response("[]", {
      status: 200,
      headers: { "content-type": "text/plain" },
    })),
    /Content-Type JSON/,
  );
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    })),
    /lista JSON vazia/,
  );
});

test("key preflight diagnoses access denial separately from endpoint and network failures without logging bodies", async () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  };
  for (const status of [401, 403]) {
    await assert.rejects(
      verifyPublishableKeyForProject(env, async () => new Response("private-response-body", {
        status,
        headers: { "sb-error-code": "ACCESS_DENIED" },
      })),
      (error) => error.message.includes(`HTTP ${status}; código ACCESS_DENIED`)
        && error.message.includes("grant SELECT de anon")
        && !error.message.includes("private-response-body"),
    );
  }
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response("private-response-body", { status: 404 })),
    (error) => error.message.includes("HTTP 404") && !error.message.includes("private-response-body"),
  );
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response("private-response-body", { status: 503 })),
    (error) => error.message.includes("HTTP 503") && !error.message.includes("private-response-body"),
  );
  await assert.rejects(
    verifyPublishableKeyForProject(env, async () => new Response(null, {
      status: 302,
      headers: { location: "https://untrusted.example/" },
    })),
    /HTTP 302/,
  );
});

test("key preflight distinguishes network categories and never treats them as invalid credentials", async () => {
  const env = {
    NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
  };
  for (const [cause, category] of [
    [{ code: "ENOTFOUND" }, "DNS"],
    [{ code: "ETIMEDOUT" }, "timeout"],
    [{ code: "ERR_TLS_CERT_ALTNAME_INVALID" }, "TLS"],
    [{ code: "ERR_PROXY_CONNECTION_FAILED" }, "proxy"],
    [{ name: "AbortError" }, "timeout"],
  ]) {
    await assert.rejects(
      verifyPublishableKeyForProject(env, async () => {
        throw new TypeError("fetch failed", { cause });
      }),
      (error) => error.message.includes(`falha de ${category}`)
        && error.message.includes("nenhuma conclusão sobre a chave")
        && !error.message.includes(SUPABASE_KEY),
    );
  }
});

test("publishable preflight keeps HOLD when its local timeout expires", async () => {
  await assert.rejects(
    verifyPublishableKeyForProject({
      NEXT_PUBLIC_SUPABASE_URL: SUPABASE_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: SUPABASE_KEY,
    }, async (_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    }), 5),
    /HOLD: consulta sem linhas a public\.projects excedeu 5 ms/,
  );
});

test("safe mode allows Supabase reads but denies every PostgREST, Storage and RPC mutation", () => {
  for (const method of ["GET", "HEAD"]) {
    assert.equal(browserRequest(`${SUPABASE_URL}/rest/v1/projects?select=id`, method).allowed, true);
  }
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(browserRequest(`${SUPABASE_URL}/rest/v1/projects`, method).allowed, false);
    assert.equal(browserRequest(`${SUPABASE_URL}/rest/v1/rpc/leave_chat`, method).allowed, false);
    assert.equal(browserRequest(`${SUPABASE_URL}/storage/v1/object/private/files`, method).allowed, false);
  }
});

test("only explicit login, refresh and logout Auth requests are allowed", () => {
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, "POST").allowed, true);
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, "POST").allowed, true);
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/logout`, "POST").allowed, true);
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/signup`, "POST").allowed, false);
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/admin/users`, "POST").allowed, false);
  assert.equal(browserRequest(`${SUPABASE_URL}/auth/v1/user`, "PUT").allowed, false);
});

test("same-origin business mutations and all payment/reconciliation routes are blocked", () => {
  assert.equal(browserRequest("/api/admin/session", "POST").allowed, true);
  assert.equal(browserRequest("/api/admin/session", "DELETE").allowed, true);
  assert.equal(browserRequest("/api/admin/work-items?kind=tasks", "GET").allowed, true);
  assert.equal(browserRequest("/api/admin/work-items", "POST").allowed, false);
  assert.equal(browserRequest("/api/chat/attachments/prepare", "POST").allowed, false);
  assert.equal(browserRequest("/api/mercadopago/order/123", "GET").allowed, false);
  assert.equal(browserRequest("/api/mercadopago/order", "POST").allowed, false);
});

test("provider payment hosts are blocked for reads and writes; other remote mutations are denied", () => {
  for (const url of [
    "https://api.mercadopago.com/v1/orders/123",
    "https://www.mercadopago.com.br/checkout/123",
    "https://api.mercadolibre.com/items/123",
  ]) {
    assert.equal(browserRequest(url, "GET").allowed, false);
    assert.equal(browserRequest(url, "POST").allowed, false);
  }
  assert.equal(browserRequest("https://example.test/read", "GET").allowed, true);
  assert.equal(browserRequest("https://example.test/write", "POST").allowed, false);
});

test("server policy allows local Next internals and read-only Supabase calls only", () => {
  const evaluateServer = (url, method) => evaluateReadOnlyDevRequest({
    input: url,
    init: { method },
    baseUrl: "http://127.0.0.1:3000/",
    supabaseUrl: SUPABASE_URL,
    server: true,
    enabled: true,
  });
  assert.equal(evaluateServer("http://127.0.0.1:3000/_next/webpack-hmr", "GET").allowed, true);
  assert.equal(evaluateServer("http://127.0.0.1:3000/api/admin/work-items", "POST").allowed, false);
  assert.equal(evaluateServer("http://127.0.0.1:54321/postgres", "POST").allowed, false);
  assert.equal(evaluateServer(`${SUPABASE_URL}/rest/v1/projects`, "GET").allowed, true);
  assert.equal(evaluateServer(`${SUPABASE_URL}/rest/v1/projects`, "POST").allowed, false);
  assert.equal(evaluateServer("https://api.mercadopago.com/v1/orders/123", "GET").allowed, false);
});

test("safe fetch returns a blocked response without calling the network implementation", async () => {
  let calls = 0;
  const guarded = createReadOnlyDevFetch(async () => {
    calls += 1;
    return new Response("ok");
  }, () => ({
    baseUrl: "http://127.0.0.1:3000/",
    supabaseUrl: SUPABASE_URL,
    server: false,
    enabled: true,
  }));
  const response = await guarded("/api/admin/work-items", { method: "POST" });
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test("chat, admin chat and checkout suppress their mount-time writes in safe development", async () => {
  const chat = await readFile(new URL("../../src/components/workspace/ChatPage.tsx", import.meta.url), "utf8");
  const adminChat = await readFile(new URL("../../src/app/admin/chat/page.tsx", import.meta.url), "utf8");
  const checkout = await readFile(new URL("../../src/app/checkout/checkout-experience.tsx", import.meta.url), "utf8");

  assert.match(chat, /const READ_ONLY_DEVELOPMENT =\s*process\.env\.NODE_ENV === 'development' &&\s*process\.env\.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === 'true'/);
  assert.match(chat, /if \(!supportChannel && !READ_ONLY_DEVELOPMENT\)/);
  assert.match(chat, /else if \(!READ_ONLY_DEVELOPMENT\)/);
  assert.match(adminChat, /const READ_ONLY_DEVELOPMENT =\s*process\.env\.NODE_ENV === 'development' &&\s*process\.env\.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY === 'true'/);
  assert.match(adminChat, /if \(!READ_ONLY_DEVELOPMENT\)\s*\{\s*await supabase\.from\('profiles'\)\.upsert/);
  assert.match(checkout, /const shouldMonitorOrder = !READ_ONLY_DEVELOPMENT && order\?\.status === "pending"/);
  assert.match(checkout, /if \(READ_ONLY_DEVELOPMENT\)\s*\{\s*setMessage\("Pagamentos estão desativados/);
});

test("every Mercado Pago API route exits through the development payment gate", async () => {
  const routes = [
    "../../src/app/api/mercadopago/order/route.ts",
    "../../src/app/api/mercadopago/order/[id]/route.ts",
    "../../src/app/api/mercadopago/webhook/route.ts",
    "../../src/app/api/mercadopago/brick/payment/route.ts",
    "../../src/app/api/mercadopago/brick/payment/attempt/[id]/route.ts",
    "../../src/app/api/mercadopago/internal-test/route.ts",
  ];
  for (const route of routes) {
    const source = await readFile(new URL(route, import.meta.url), "utf8");
    assert.match(source, /const disabled = rejectPaymentInReadOnlyDevelopment\(\);\s*if \(disabled\) return disabled;/, route);
  }
});
