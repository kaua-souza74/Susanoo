import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

const lib = path.resolve(import.meta.dirname, "../src/lib/ai-summary");
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:empty" };
    if (specifier.startsWith("./") && context.parentURL?.includes("/ai-summary/")) return next(pathToFileURL(path.join(lib, `${specifier.slice(2)}.ts`)).href, context);
    return next(specifier, context);
  },
  load(url, context, next) { return url === "mock:empty" ? { format: "module", shortCircuit: true, source: "export {};" } : next(url, context); },
});
const { redact } = await import("../src/lib/ai-summary/redact.ts");
const { generateSummary, parseSummary, SUMMARY_MODELS } = await import("../src/lib/ai-summary/model.ts");
const { projectMaterial } = await import("../src/lib/ai-summary/material.ts");

test("dados pessoais e segredos não saem para a IA", () => {
  const clean = redact("Meu e-mail é ana.b@loja.com.br, fone (11) 98765-4321, CPF 123.456.789-09, CNPJ 12.345.678/0001-90, cartão 4111 1111 1111 1111, senha: abc123!");
  for (const secret of ["ana.b", "98765", "456.789", "0001-90", "4111", "abc123"]) assert.ok(!clean.includes(secret), `${secret} em: ${clean}`);
  assert.equal(redact("fone (11) 98765-4321"), "fone [número removido]");
  assert.ok(!redact("veja https://x.supabase.co/storage/v1/object/sign/a.png?token=segredo").includes("segredo"));
});
test("o que importa para o projeto continua legível", () => {
  const text = "Quero 3 páginas até 20/01/2027, cor #7c3aed, orçamento de R$ 1.500,00, parecido com https://exemplo.com/loja";
  assert.equal(redact(text), text);
});
test("resposta da IA é validada", () => {
  assert.deepEqual(parseSummary('```json\n{"objetivo":"Loja","pedidos":["Roxo",7],"duvidas":"x"}\n```'), { objetivo: "Loja", pedidos: ["Roxo"], referencias: [], decisoes: [], duvidas: [] });
  for (const bad of ["", "sem json", "{}", null]) assert.equal(parseSummary(bad), null);
});

const good = { choices: [{ message: { content: '{"objetivo":"Loja de doces"}' } }] };
async function withAnswers(answers, run) {
  process.env.CLOUDFLARE_ACCOUNT_ID = "conta"; process.env.CLOUDFLARE_AI_TOKEN = "chave";
  const original = globalThis.fetch; const used = [];
  globalThis.fetch = async (_url, init) => { used.push(JSON.parse(init.body).model); const [status, body] = answers[used.length - 1]; return new Response(JSON.stringify(body), { status }); };
  try { await run(used); } finally { globalThis.fetch = original; }
}
test("modelo fora do ar passa para o próximo", () => withAnswers([[429, { errors: [{ code: 3040 }] }], [200, good]], async (used) => {
  assert.equal((await generateSummary("x")).model, SUMMARY_MODELS[1]);
  assert.deepEqual(used, SUMMARY_MODELS.slice(0, 2));
}));
test("cota do dia esgotada para na hora", () => withAnswers([[429, { errors: [{ code: 3036 }] }]], async (used) => {
  await assert.rejects(generateSummary("x"), { status: 429 });
  assert.equal(used.length, 1);
}));
test("chave recusada não tenta outros modelos", () => withAnswers([[401, {}]], async (used) => {
  await assert.rejects(generateSummary("x"), { status: 503 });
  assert.equal(used.length, 1);
}));

test("material do projeto não lê a conversa de suporte e troca nomes por papéis", async () => {
  const calls = [];
  const rows = { messages: [{ user_id: "cli", content: "Quero azul", created_at: "2026-12-20T10:00:00Z" }], chats: [{ id: "dm1" }], customization_markers: [{ comment: "Trocar logo", status: "open" }], tasks: [] };
  const db = { from(table) { const call = { table, filters: [] }; calls.push(call); const q = new Proxy({}, { get: (_t, key) => key === "then" ? (ok) => ok({ data: rows[table], error: null }) : (...args) => { call.filters.push([key, ...args]); return q; } }); return q; } };
  const material = await projectMaterial(db, { id: "p1", name: "Loja", description: null, client_id: "cli", developer_id: "dev" });
  assert.match(material, /Cliente: Quero azul/);
  assert.match(material, /\(pendente\) Trocar logo/);
  const chats = calls.find((call) => call.table === "chats");
  assert.ok(chats.filters.some((f) => f[0] === "eq" && f[2] === "dm"));
  assert.ok(chats.filters.some((f) => f[0] === "contains" && f[2].join() === "cli,dev"));
});
