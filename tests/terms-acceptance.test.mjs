import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
globalThis.__calls = [];
globalThis.__updateError = null;
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:empty" };
    if (specifier === "./marketplace-cart") return { shortCircuit: true, url: "mock:cart" };
    if (specifier === "./supabase-admin") return { shortCircuit: true, url: "mock:db" };
    if (specifier.startsWith("@/")) return next(pathToFileURL(path.join(root, "src", `${specifier.slice(2)}.ts`)).href, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    const source = {
      "mock:empty": "export {};",
      "mock:cart": "export class MarketplaceCartError extends Error { constructor(m, status) { super(m); this.status = status; } }",
      "mock:db": `export const getSupabaseAdminClient = () => { const call = {}; const q = {
        from(t) { call.table = t; return q; }, update(v) { call.values = v; return q; },
        eq(c, v) { call.eq = [c, v]; return q; },
        async is(c, v) { call.is = [c, v]; globalThis.__calls.push(call); return { error: globalThis.__updateError }; } }; return q; };`,
    }[url];
    return source ? { format: "module", shortCircuit: true, source } : next(url, context);
  },
});
const { assertTermsAccepted, recordTermsAcceptance } = await import("../src/lib/mercadopago/terms-acceptance.ts");
const { LEGAL_VERSION } = await import("../src/lib/legal-version.ts");
const { parseOrderRequest } = await import("../src/lib/mercadopago/order-input.ts");

test("charge requires the current terms version", () => {
  assert.doesNotThrow(() => assertTermsAccepted(LEGAL_VERSION));
  assert.throws(() => assertTermsAccepted(undefined), /Aceite os Termos/);
  assert.throws(() => assertTermsAccepted("2020-01-01"), /atualizados/);
  assert.throws(() => assertTermsAccepted(true), { status: 400 });
});
test("acceptance is stored once with version and time", async () => {
  await recordTermsAcceptance("order-1");
  const [call] = globalThis.__calls;
  assert.equal(call.table, "payment_orders");
  assert.deepEqual(call.eq, ["id", "order-1"]);
  assert.deepEqual(call.is, ["terms_accepted_at", null]);
  assert.equal(call.values.terms_version, LEGAL_VERSION);
  assert.ok(Date.parse(call.values.terms_accepted_at));
});
test("failure to store blocks the charge", async () => {
  globalThis.__updateError = new Error("db");
  await assert.rejects(recordTermsAcceptance("order-1"), { status: 503 });
});
test("request parser carries the accepted version to the server", () => {
  const body = { serviceId: "marketplace-cart", paymentMethod: "pix", checkoutSessionId: "11111111-1111-4111-8111-111111111111", termsVersion: LEGAL_VERSION };
  assert.equal(parseOrderRequest(JSON.stringify(body)).termsVersion, LEGAL_VERSION);
});
