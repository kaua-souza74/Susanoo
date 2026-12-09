import assert from "node:assert/strict";
import test from "node:test";
import { assertLocalLabUrl, assertLocalRuntimeEnvironment, isAllowedBrowserTarget, isAllowedServerSocket, LAB_API_ORIGIN, NEXT_ORIGIN } from "./next-local-network-guard.mjs";

test("only the authorized local Supabase gateway and app origins are accepted", () => {
  assert.equal(assertLocalLabUrl(LAB_API_ORIGIN).origin, LAB_API_ORIGIN);
  assert.equal(assertLocalLabUrl(NEXT_ORIGIN).origin, NEXT_ORIGIN);
  assert.throws(() => assertLocalLabUrl("https://production.supabase.co"));
  assert.throws(() => assertLocalLabUrl("http://127.0.0.1:56432"));
  assert.throws(() => assertLocalLabUrl("http://user:pass@127.0.0.1:56431"));
});

test("browser allowlist blocks remote HTTP, HTTPS and direct database access", () => {
  assert.equal(isAllowedBrowserTarget("http://127.0.0.1:3001/"), true);
  assert.equal(isAllowedBrowserTarget("http://127.0.0.1:56431/auth/v1/health"), true);
  assert.equal(isAllowedBrowserTarget("ws://127.0.0.1:3001/_next/webpack-hmr"), true);
  assert.equal(isAllowedBrowserTarget("https://api.mercadopago.com/v1/orders"), false);
  assert.equal(isAllowedBrowserTarget("https://susanoo.com.br"), false);
  assert.equal(isAllowedBrowserTarget("http://127.0.0.1:56432"), false);
  assert.equal(isAllowedBrowserTarget("http://127.0.0.1:54321"), false);
});

test("server IPC can use only loopback OS-ephemeral sockets", () => {
  assert.equal(isAllowedServerSocket("127.0.0.1", 50000), true);
  assert.equal(isAllowedServerSocket("::1", 60000), true);
  assert.equal(isAllowedServerSocket("127.0.0.1", 3002), true);
  assert.equal(isAllowedServerSocket("192.168.1.10", 50000), false);
  assert.equal(isAllowedServerSocket("127.0.0.1", 443), false);
});

test("runtime requires local Supabase and payment-off configuration", () => {
  const valid = {
    NODE_ENV: "development",
    VERCEL_ENV: "development",
    NEXT_PUBLIC_SUPABASE_URL: LAB_API_ORIGIN,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "synthetic-local-publishable-key",
    SUPABASE_SERVICE_ROLE_KEY: "synthetic-local-service-key",
    MERCADO_PAGO_SANDBOX: "false",
  };
  assert.doesNotThrow(() => assertLocalRuntimeEnvironment(valid));
  assert.throws(() => assertLocalRuntimeEnvironment({ ...valid, NEXT_PUBLIC_SUPABASE_URL: "https://production.supabase.co" }));
  assert.throws(() => assertLocalRuntimeEnvironment({ ...valid, MERCADO_PAGO_ORDERS_ACCESS_TOKEN: "present" }));
  assert.throws(() => assertLocalRuntimeEnvironment({ ...valid, MERCADO_PAGO_SANDBOX: "true" }));
});
