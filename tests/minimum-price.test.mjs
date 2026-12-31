import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { MIN_SITE_PRICE, parseCatalogPrice } from "../src/lib/commerce/catalog-contract.mjs";
import { MARKETPLACE_CART_SERVICE_ID } from "../src/lib/mercadopago/services.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("o preço mínimo é R$ 49,99", () => {
  assert.equal(MIN_SITE_PRICE, 49.99);
  assert.ok(parseCatalogPrice("49,99") >= MIN_SITE_PRICE);
  assert.ok(parseCatalogPrice("49,98") < MIN_SITE_PRICE);
});

test("só o carrinho do marketplace pode ser cobrado", async () => {
  const source = read("src/lib/mercadopago/service-access.ts");
  assert.equal(MARKETPLACE_CART_SERVICE_ID, "marketplace-cart");
  assert.match(source, /return serviceId === MARKETPLACE_CART_SERVICE_ID;/);
  for (const route of ["order", "brick/payment"]) {
    assert.match(read(`src/app/api/mercadopago/${route}/route.ts`), /if \(!canPurchaseService\(body\.serviceId\)\) \{\s*return errorResponse\([^)]*403\)/);
  }
});

test("a aprovação recusa anúncio abaixo do mínimo", () => {
  assert.match(read("src/app/api/admin/marketplace/templates/[id]/route.ts"), /body\.status === "approved" && template\.price !== null && !\(Number\(template\.price\) >= MIN_SITE_PRICE\)/);
});

test("não sobrou preço inicial antigo nas telas", () => {
  for (const file of ["src/app/page.tsx", "src/components/CustomSiteRequestModal.tsx", "src/components/ui/publish-marketplace-modal.tsx"]) {
    assert.doesNotMatch(read(file), /(a partir de|em torno de|MIN_BUDGET = )\s*(R\$)?\s*200/i);
  }
});
