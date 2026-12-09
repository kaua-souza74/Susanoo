import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { createReadOnlyDevFetch, evaluateReadOnlyDevRequest } from "../src/lib/dev-read-only-policy.mjs";
import { setProjectLike } from "../src/lib/profile-social.mjs";
import { getPublicSiteUrl, isMarketplaceSimulationEnabled, loadMarketplaceSimulation } from "../src/lib/commerce/marketplace-simulation.mjs";

const SUPABASE = "https://dgbubqnzzttdkmlnifsa.supabase.co";
const PROJECT = "11111111-1111-4111-8111-111111111111";
const TEMPLATE = "22222222-2222-4222-8222-222222222222";
const USER = "33333333-3333-4333-8333-333333333333";
const context = (allowBusinessWrites = true, server = false) => ({
  baseUrl: "http://127.0.0.1:3000/", supabaseUrl: SUPABASE, server, enabled: true, allowBusinessWrites,
});

test("functional mode permits configured Supabase business actions without permitting other remote writes", () => {
  for (const server of [false, true]) {
    for (const method of ["POST", "PATCH", "DELETE"]) {
      for (const endpoint of ["/rest/v1/likes", "/rest/v1/cart_items", "/rest/v1/rpc/allowed_by_rls", "/storage/v1/object/avatars/file", "/auth/v1/user"]) {
        assert.equal(evaluateReadOnlyDevRequest({ ...context(true, server), input: `${SUPABASE}${endpoint}`, init: { method } }).allowed, true);
      }
      assert.equal(evaluateReadOnlyDevRequest({ ...context(true, server), input: "https://another-project.supabase.co/rest/v1/likes", init: { method } }).allowed, false);
    }
  }
  for (const endpoint of ["/api/admin/work-items", "/api/admin/projects", "/api/chat/attachments/prepare"]) {
    assert.equal(evaluateReadOnlyDevRequest({ ...context(), input: endpoint, init: { method: "POST" } }).allowed, true);
  }
  assert.equal(evaluateReadOnlyDevRequest({ ...context(), input: "http://127.0.0.1:5432/", init: { method: "POST" } }).allowed, false);
  assert.equal(evaluateReadOnlyDevRequest({ ...context(false), input: `${SUPABASE}/rest/v1/likes`, init: { method: "POST" } }).allowed, false);
});

test("functional mode still rejects Mercado Pago, reconciliation and unapproved HTTP writes", () => {
  for (const input of ["/api/mercadopago/order", "/api/mercadopago/order/123", "https://api.mercadopago.com/v1/payments", "https://www.mercadopago.com.br/checkout", "https://api.mercadolibre.com/payments"]) {
    for (const method of ["GET", "POST", "DELETE"]) {
      assert.equal(evaluateReadOnlyDevRequest({ ...context(), input, init: { method } }).allowed, false);
    }
  }
  assert.equal(evaluateReadOnlyDevRequest({ ...context(), input: "/api/unapproved", init: { method: "POST" } }).allowed, false);
});

test("actual Supabase SDK favorite insert and delete cross the functional guard with only permitted RETURNING columns", async () => {
  const requests = [];
  let saved = false;
  const fetch = createReadOnlyDevFetch(async (input, init) => {
    requests.push({ url: new URL(String(input)), init });
    if (init.method === "POST") { saved = true; return new Response(null, { status: 201 }); }
    if (init.method === "DELETE") { saved = false; return new Response(null, { status: 204 }); }
    return Response.json(saved ? [{ project_id: PROJECT }] : []);
  }, context);
  const client = createClient(SUPABASE, "sb_publishable_synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch },
  });
  assert.equal(await setProjectLike(client, USER, PROJECT, false), true);
  assert.equal(await setProjectLike(client, USER, PROJECT, true), false);
  assert.deepEqual(requests.map(({ init }) => init.method), ["POST", "GET", "DELETE", "GET"]);
  assert.deepEqual(JSON.parse(requests[0].init.body), { user_id: USER, project_id: PROJECT });
  assert.equal(requests[2].url.searchParams.get("user_id"), `eq.${USER}`);
  assert.equal(requests[2].url.searchParams.get("project_id"), `eq.${PROJECT}`);
  assert.ok(requests.every(({ url }) => url.pathname === "/rest/v1/likes"));
  assert.ok(requests.filter(({init}) => init.method !== "GET").every(({init,url}) => !new Headers(init.headers).get("prefer")?.includes("return=representation") && !url.searchParams.has("select")));
  assert.ok(requests.filter(({init}) => init.method === "GET").every(({url}) => url.searchParams.get("select") === "project_id"));
});

test("read-only failure survives actual SDK parsing and reports the launcher cause instead of success", async () => {
  let networkCalls = 0;
  const fetch = createReadOnlyDevFetch(async () => { networkCalls++; throw new Error("unexpected network"); }, () => context(false));
  const client = createClient(SUPABASE, "sb_publishable_synthetic", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch },
  });
  await assert.rejects(setProjectLike(client, USER, PROJECT, false), error => error.code === "SUSANOO_DEV_READ_ONLY" && error.message.includes("Reinicie npm run dev"));
  assert.equal(networkCalls, 0);
});

test("RLS rejections and an unexpected returned identity never produce favorite success", async () => {
  for (const result of [{ data: null, error: { code: "42501" } }, { data: { project_id: TEMPLATE }, error: null }]) {
    for (const isLiked of [false, true]) {
      const builder = { insert() { return this; }, delete() { return this; }, eq() { return this; }, select() { return this; }, then(resolve,reject) { return Promise.resolve(result).then(resolve,reject); }, single: async () => result, maybeSingle: async () => result };
      await assert.rejects(setProjectLike({ from: () => builder }, USER, PROJECT, isLiked), /Não foi possível/);
    }
  }
});

function catalogMock(results) {
  const calls = [];
  return { calls, client: { from(table) {
    calls.push(["from", table]);
    return {
      select(fields) { calls.push([table, "select", fields]); return this; },
      eq(field, value) { calls.push([table, "eq", field, value]); return this; },
      in(field, values) { calls.push([table, "in", field, values]); return Promise.resolve(results[table] ?? { data: [], error: null }); },
    };
  } } };
}
const projectItem = { id: PROJECT, source: "project", price: 0, name: "forged" };
const templateItem = { id: TEMPLATE, source: "marketplace_template", price: 0.01, name: "forged" };

test("simulation trusts persisted catalog data, keeps a missing project price unknown and does not write", async () => {
  const { client, calls } = catalogMock({
    projects: { data: [{ id: PROJECT, name: "Site", cover_url: "cover" }], error: null },
    marketplace_templates: { data: [{ id: TEMPLATE, name: "Template", price: "22.00", cover_images: ["image"] }], error: null },
  });
  const result = await loadMarketplaceSimulation(client, [projectItem, templateItem]);
  assert.deepEqual(result, [
    { id: PROJECT, source: "project", name: "Site", coverUrl: "cover", amountInCents: null },
    { id: TEMPLATE, source: "marketplace_template", name: "Template", coverUrl: "image", amountInCents: 2200 },
  ]);
  assert.ok(calls.some(call => JSON.stringify(call) === JSON.stringify(["projects", "eq", "show_in_gallery", true])));
  assert.ok(calls.some(call => JSON.stringify(call) === JSON.stringify(["marketplace_templates", "eq", "status", "approved"])));
  assert.ok(calls.every(call => !["insert", "update", "delete", "rpc", "upsert"].includes(call[1])));
});

test("simulation distinguishes persisted zero price from a missing or invalid commercial price", async () => {
  for (const price of [0, "0.00", 22, "22.00", 1.01]) {
    const { client } = catalogMock({ marketplace_templates: { data: [{ id: TEMPLATE, name: "Site", price }], error: null } });
    assert.equal((await loadMarketplaceSimulation(client, [templateItem]))[0].amountInCents, Math.round(Number(price) * 100));
  }
  for (const price of [null, undefined, "", " ", true, {}, -1, Infinity, "invalid", "1.001", 1.001, Number.MAX_SAFE_INTEGER]) {
    const { client } = catalogMock({ marketplace_templates: { data: [{ id: TEMPLATE, name: "Site", price }], error: null } });
    await assert.rejects(loadMarketplaceSimulation(client, [templateItem]), /preço/);
  }
});

test("simulation refuses empty, malformed, duplicate and excessive cart entries before querying", async () => {
  for (const items of [[], null, [{}], [{ ...projectItem, id: "bad" }], [{ ...projectItem, source: "commerce" }], [projectItem, projectItem], Array.from({ length: 51 }, () => projectItem)]) {
    const { client, calls } = catalogMock({});
    await assert.rejects(loadMarketplaceSimulation(client, items));
    assert.equal(calls.length, 0);
  }
});

test("missing, inaccessible, unapproved and failed catalog reads cannot be simulated as purchases", async () => {
  for (const result of [{ data: [], error: null }, { data: null, error: { code: "42501" } }]) {
    const { client } = catalogMock({ marketplace_templates: result });
    await assert.rejects(loadMarketplaceSimulation(client, [templateItem]), /catálogo/);
  }
});

test("simulation is unavailable in production, test, or development without its explicit flag", () => {
  for (const env of [undefined, "production", "test"]) assert.equal(isMarketplaceSimulationEnabled(env, "true"), false);
  for (const flag of [undefined, "false", "1"]) assert.equal(isMarketplaceSimulationEnabled("development", flag), false);
  assert.equal(isMarketplaceSimulationEnabled("development", "true"), true);
});

test("demo link uses only persisted HTTP(S) URLs, with a domain fallback and no executable schemes", () => {
  assert.equal(getPublicSiteUrl({ deploy_url: "https://demo.example/path", domain_url: "other.example" }), "https://demo.example/path");
  assert.equal(getPublicSiteUrl({ deploy_url: null, demo_url: "https://template.example" }), "https://template.example/");
  assert.equal(getPublicSiteUrl({ deploy_url: "javascript:alert(1)", domain_url: "site.example" }), "https://site.example/");
  for (const deploy_url of ["javascript:443", "data:text/html,test", "file:///test", "https://user:password@site.example", "https://", " "]) {
    assert.equal(getPublicSiteUrl({ deploy_url }), null);
  }
  assert.equal(getPublicSiteUrl(null), null);
});

test("checkout is explicitly gated, needs a user action to read and never approves payments or creates entitlements", async () => {
  const [route, component] = await Promise.all([
    readFile(new URL("../src/app/dashboard/checkout/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/marketplace/MarketplaceSimulationCheckout.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(route, /if \(isMarketplaceSimulationEnabled\(process\.env\.NODE_ENV, process\.env\.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES\)\)/);
  assert.match(component, /onClick=\{\(\) => void review\(\)\}/);
  assert.doesNotMatch(component, /useEffect|\.insert\(|\.update\(|\.delete\(|\.rpc\(|mercadopago|clearCart/);
  assert.match(component, /fetch\("\/api\/development\/purchases"/);
  assert.match(component, /Nenhum pagamento foi processado/);
});
