import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const mocks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:server-only" };
    if (specifier === "./supabase-admin") return { shortCircuit: true, url: "mock:payment-client" };
    if (["./services", "./status", "./marketplace-cart"].includes(specifier)) {
      return nextResolve(new URL(`${specifier}.ts`, context.parentURL).href, context);
    }
    if (specifier === "@/lib/project-stage") return nextResolve(new URL("../src/lib/project-stage.ts", import.meta.url).href, context);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:server-only") return { shortCircuit: true, format: "module", source: "export {}" };
    if (url === "mock:payment-client") {
      return { shortCircuit: true, format: "module", source: "export const getSupabaseAdminClient = () => globalThis.paymentOrderTestClient;" };
    }
    return nextLoad(url, context);
  },
});

const { syncPaymentOrderFromProvider } = await import("../src/lib/mercadopago/payment-orders.ts");
mocks.deregister();

const order = {
  id: "local-order", userId: "buyer", serviceId: "site-institucional",
  amountInCents: 149900, currency: "BRL", providerOrderId: "provider-order",
  externalReference: "SUS-test-order", checkoutSessionId: "test-session",
  idempotencyKey: "test-key", paymentMethod: "pix", status: "approved",
  providerStatus: "processed", statusDetail: "accredited",
  approvedAt: "2026-01-01T00:00:00Z",
};
const approvedSnapshot = {
  providerOrderId: order.providerOrderId, externalReference: order.externalReference, amountInCents: order.amountInCents, currency: "BRL",
  status: "approved", providerStatus: "processed", providerStatusDetail: "accredited",
};

function database(status) {
  let row = {
    id: order.id, user_id: order.userId, service_id: order.serviceId, amount_cents: order.amountInCents,
    currency: order.currency, provider_order_id: order.providerOrderId, external_reference: order.externalReference,
    checkout_session_id: order.checkoutSessionId, idempotency_key: order.idempotencyKey, payment_method: order.paymentMethod,
    status, provider_status: status, status_detail: status, approved_at: order.approvedAt,
  };
  const writes = [];
  globalThis.paymentOrderTestClient = {
    from(table) {
      if (table === "marketplace_purchases") {
        const query = { update: () => query, select: () => query, eq: () => query, in: () => query, then: (ok) => ok({ data: [], error: null }) };
        return query;
      }
      assert.equal(table, "payment_orders");
      let changes;
      const filters = {};
      return {
        eq(column, value) { filters[column] = value; return this; },
        is(column, value) { filters[column] = value; return this; },
        update(values) { changes = values; return this; },
        select() { return this; },
        async maybeSingle() {
          if (!Object.entries(filters).every(([column, value]) => row[column] === value)) {
            return { data: null, error: null };
          }
          if (changes) {
            row = { ...row, ...changes };
            writes.push(row.status);
          }
          return { data: row, error: null };
        },
      };
    },
  };
  return writes;
}

test("uma atualização atrasada não sobrescreve um reembolso gravado", async () => {
  const writes = database("refunded");
  const result = await syncPaymentOrderFromProvider(order, approvedSnapshot);
  assert.equal(result.status, "refunded");
  assert.deepEqual(writes, []);
});

test("o reembolso é gravado após reler uma aprovação concorrente", async () => {
  const writes = database("approved");
  const refund = { ...approvedSnapshot, status: "refunded", providerStatus: "refunded", providerStatusDetail: "refunded" };
  const result = await syncPaymentOrderFromProvider({ ...order, status: "pending", approvedAt: null }, refund);
  assert.equal(result.status, "refunded");
  assert.equal(result.approvedAt, order.approvedAt);
  assert.deepEqual(writes, ["refunded"]);
});
