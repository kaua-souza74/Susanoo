import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) => specifier === "server-only"
    ? { shortCircuit: true, url: "data:text/javascript,export {}" }
    : next(specifier, context),
});
process.env.MERCADO_PAGO_ORDERS_ACCESS_TOKEN = "token-de-teste";

const { cancelMercadoPagoOrder, getMercadoPagoOrderClient } = await import("../src/lib/mercadopago/server.ts");
const used = [];
globalThis.fetch = async (_url, { headers, method }) => {
  const key = headers["X-Idempotency-Key"];
  // Igual ao Mercado Pago: chave repetida em outra operação é recusada.
  if (method === "POST" && used.includes(key)) return Response.json({ message: "idempotency_key_already_used" }, { status: 409 });
  if (method === "POST") used.push(key);
  return Response.json({ id: "ORD01" });
};

test("cancelar logo depois de criar usa uma chave nova", async () => {
  await getMercadoPagoOrderClient().create({ body: {}, requestOptions: { idempotencyKey: "chave-do-pix" } });
  assert.equal(await cancelMercadoPagoOrder("ORD01"), true);
  assert.equal(await cancelMercadoPagoOrder("ORD02"), true);
  assert.equal(new Set(used).size, 3);
});

test("recusa do Mercado Pago não derruba quem chamou", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  globalThis.fetch = async () => Response.json({ message: "cannot_cancel_order" }, { status: 409 });
  assert.equal(await cancelMercadoPagoOrder("ORD01"), false);
  assert.match(log.mock.calls[0].arguments[0], /mercadopago_cancel_error/);
});
