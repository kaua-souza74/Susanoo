import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) { return specifier === "server-only" ? { shortCircuit: true, url: "mock:empty" } : next(specifier, context); },
  load(url, context, next) { return url === "mock:empty" ? { format: "module", shortCircuit: true, source: "export {};" } : next(url, context); },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://exemplo.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "chave-publica";
const { getPublicTemplate, listPublicTemplates } = await import("../src/lib/public-catalog.ts");
const id = "11111111-1111-4111-8111-111111111111";

async function withRows(rows, run, status = 200) {
  const original = globalThis.fetch; const urls = [];
  globalThis.fetch = async (url) => { urls.push(String(url)); return new Response(JSON.stringify(rows), { status }); };
  try { await run(urls); } finally { globalThis.fetch = original; }
}

test("só modelos aprovados são lidos, com a chave pública", () => withRows([{ id, name: "Loja", price: "199", cover_images: ["https://x.supabase.co/a.png", "javascript:alert(1)", "http://x/b.png"], demo_url: "javascript:alert(1)", tags: ["Loja", 3] }], async (urls) => {
  const template = await getPublicTemplate(id);
  assert.match(urls[0], /status=eq\.approved/);
  assert.match(urls[0], new RegExp(`id=eq\\.${id}`));
  assert.equal(template.price, 199);
  assert.deepEqual(template.covers, ["https://x.supabase.co/a.png"]);
  assert.equal(template.demoUrl, null);
  assert.deepEqual(template.tags, ["Loja"]);
}));
test("id inválido nem consulta o banco", () => withRows([], async (urls) => {
  assert.equal(await getPublicTemplate("../profiles"), null);
  assert.equal(urls.length, 0);
}));
test("falha do banco não derruba o sitemap", () => withRows({ message: "erro" }, async () => {
  assert.deepEqual(await listPublicTemplates(), []);
}, 500));
test("preço vazio ou zero vira sob consulta", () => withRows([{ id, name: "A", price: null }, { id, name: "B", price: 0 }], async () => {
  assert.deepEqual((await listPublicTemplates()).map((t) => t.price), [null, null]);
}));
