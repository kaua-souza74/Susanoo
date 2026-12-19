import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

const state = {};
globalThis.__guard = state;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:empty" };
    if (specifier === "./supabase-admin") return { shortCircuit: true, url: "mock:admin" };
    if (specifier === "./server") return { shortCircuit: true, url: "mock:mp" };
    if (specifier === "@/lib/project-stage") return next(new URL("../src/lib/project-stage.ts", import.meta.url).href, context);
    if (specifier.startsWith("./") && context.parentURL?.includes("/src/")) return next(`${specifier}.ts`, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "mock:empty") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:mp") return { format: "module", shortCircuit: true, source: `
      const s = globalThis.__guard;
      export const getMercadoPagoOrderClient = () => ({
        get: async ({ id }) => ({ id, external_reference: "SUS-antigo", total_amount: "199.00", transactions: { payments: [] }, ...s.afterCancel }),
      });
      export const cancelMercadoPagoOrder = async (id) => { s.cancelled.push(id); return s.afterCancel.status === "canceled"; };` };
    if (url === "mock:admin") return { format: "module", shortCircuit: true, source: `
      const s = globalThis.__guard;
      export const getSupabaseAdminClient = () => ({
        rpc: async (name) => name === "register_payment_attempt"
          ? { data: s.allowed, error: null }
          : { data: s.row?.status === "pending" || s.row?.status === "approved" ? [s.row.id] : [], error: null },
        from(table) {
          let changes; let removing = false; const f = {};
          const q = {
            select: () => q, is: () => q, in: () => q,
            update: (v) => { changes = v; return q; }, delete: () => { removing = true; return q; },
            eq: (k, v) => { f[k] = v; return q; },
            maybeSingle: async () => { if (table !== "payment_orders") return { data: null, error: null };
              if (changes) { s.row = { ...s.row, ...changes }; } return { data: s.row, error: null }; },
            then: (ok) => { if (removing) s.released.push(f.payment_order_id); ok({ data: [], error: null }); },
          };
          return q;
        },
      });` };
    return next(url, context);
  },
});

const { prepareProviderCharge, releaseRefusedCharge } = await import("../src/lib/mercadopago/checkout-guard.ts");
const { syncPaymentOrderFromProvider, PaymentOrderMismatchError } = await import("../src/lib/mercadopago/payment-orders.ts");

const order = {
  id: "novo", userId: "u", serviceId: "marketplace-cart", amountInCents: 19900, currency: "BRL", providerOrderId: null,
  externalReference: "SUS-novo", checkoutSessionId: "s", idempotencyKey: "k", paymentMethod: "pix", status: "pending",
  providerStatus: null, statusDetail: null, approvedAt: null,
};
const row = (over = {}) => ({
  id: "antigo", user_id: "u", service_id: "marketplace-cart", amount_cents: 19900, currency: "BRL", provider_order_id: "ORD01ANTIGO",
  external_reference: "SUS-antigo", checkout_session_id: "x", idempotency_key: "y", payment_method: "pix", status: "pending",
  provider_status: null, status_detail: null, approved_at: null, ...over,
});
const reset = (over) => Object.assign(state, { allowed: true, row: null, cancelled: [], released: [], afterCancel: { status: "canceled" } }, over);

test("sem outro pagamento aberto a cobrança segue", async () => {
  reset();
  await prepareProviderCharge(order);
  assert.deepEqual(state.cancelled, []);
});

test("limite de tentativas responde 429 antes de falar com o Mercado Pago", async () => {
  reset({ allowed: false, row: row() });
  await assert.rejects(prepareProviderCharge(order), (e) => e.status === 429);
  assert.deepEqual(state.cancelled, []);
});

test("Pix aberto em outra aba é cancelado antes de criar o novo", async () => {
  reset({ row: row() });
  await prepareProviderCharge(order);
  assert.deepEqual(state.cancelled, ["ORD01ANTIGO"]);
  assert.equal(state.row.status, "cancelled");
});

test("se o outro acabou de ser pago, não cobra de novo", async () => {
  reset({ row: row({ status: "approved" }) });
  await assert.rejects(prepareProviderCharge(order), (e) => e.status === 409 && /já pagou/.test(e.message));
});

test("Pix que não pôde ser cancelado explica o prazo", async () => {
  reset({ row: row(), afterCancel: { status: "action_required" } });
  await assert.rejects(prepareProviderCharge(order), (e) => e.status === 409 && /30 minutos/.test(e.message));
});

test("cartão em análise não fala de Pix", async () => {
  reset({ row: row({ payment_method: "card" }), afterCancel: { status: "processing" } });
  await assert.rejects(prepareProviderCharge(order), (e) => e.status === 409 && /em análise/.test(e.message));
});

test("outro pedido ainda sendo criado pede para aguardar", async () => {
  reset({ row: row({ provider_order_id: null }) });
  await assert.rejects(prepareProviderCharge(order), (e) => e.status === 409 && /sendo criado/.test(e.message));
});

test("só recusa definitiva do Mercado Pago libera o site", async () => {
  reset();
  for (const status of [408, 409, 500, undefined]) await releaseRefusedCharge(order, { status });
  assert.deepEqual(state.released, []);
  await releaseRefusedCharge(order, { status: 402 });
  assert.deepEqual(state.released, ["novo"]);
});

const current = { ...order, id: "antigo", externalReference: "SUS-antigo", providerOrderId: "ORD01ANTIGO", serviceId: "site-institucional" };
const snapshot = (over) => ({ providerOrderId: "ORD01ANTIGO", externalReference: "SUS-antigo", amountInCents: 19900, currency: "BRL",
  status: "approved", providerStatus: "processed", providerStatusDetail: "accredited", ...over });

test("valor ou moeda diferentes nunca viram pedido pago", async () => {
  for (const over of [{ amountInCents: 1 }, { amountInCents: null }, { currency: "USD" }]) {
    reset({ row: row({ service_id: "site-institucional" }) });
    await assert.rejects(syncPaymentOrderFromProvider(current, snapshot(over)), PaymentOrderMismatchError);
    assert.equal(state.row.status, "pending");
  }
});

test("valor certo aprova, com ou sem moeda na resposta", async () => {
  for (const currency of ["BRL", null]) {
    reset({ row: row({ service_id: "site-institucional" }) });
    assert.equal((await syncPaymentOrderFromProvider(current, snapshot({ currency }))).status, "approved");
  }
});

test("compra de teste não libera site", async () => {
  reset({ row: row({ provider_order_id: "ORDTST01ANTIGO" }) });
  const result = await syncPaymentOrderFromProvider(
    { ...current, serviceId: "marketplace-cart", providerOrderId: "ORDTST01ANTIGO" }, snapshot({ providerOrderId: "ORDTST01ANTIGO" }));
  assert.equal(result.status, "approved");
  assert.equal(state.row.fulfilled_at, undefined);
});
