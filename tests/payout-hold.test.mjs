import assert from "node:assert/strict";
import test from "node:test";

import { computeBalance } from "../src/lib/payouts/hold.ts";

const now = Date.parse("2026-12-31T12:00:00Z");
const sale = (cents, daysAgo, paymentMethod) => ({ cents, paymentMethod, name: null, createdAt: new Date(now - daysAgo * 86_400_000).toISOString() });

test("Pix libera em 8 dias, cartão e forma desconhecida em 30", () => {
  const b = computeBalance([sale(100, 8, "pix"), sale(10, 7, "pix"), sale(1000, 30, "card"), sale(1, 29, "card"), sale(5, 9, null)], 0, now);
  assert.equal(b.availableCents, 1100);
  assert.equal(b.onHoldCents, 16);
  assert.equal(b.totalSalesCents, 1116);
  assert.equal(b.releases.length, 3);
  assert.equal(b.releases[0].cents, 10);
});

test("repasse sai do saldo e estorno depois do repasse não deixa saldo negativo", () => {
  assert.equal(computeBalance([sale(500, 10, "pix")], 200, now).availableCents, 300);
  const refunded = computeBalance([sale(100, 10, "pix"), sale(50, 1, "pix")], 500, now);
  assert.equal(refunded.availableCents, 0);
  assert.equal(refunded.onHoldCents, 50);
});
