import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

// Banco falso: registra o que a função grava, sem rede.
const db = { purchases: [], projects: new Map(), notifications: new Map(), updates: [], failUpdate: false };
globalThis.__refundDb = db;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:empty" };
    if (specifier === "./supabase-admin") return { shortCircuit: true, url: "mock:admin" };
    if (specifier === "./services" || specifier === "./status") return next(`${specifier}.ts`, context);
    if (specifier === "@/lib/project-stage") return next(new URL("../src/lib/project-stage.ts", import.meta.url).href, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "mock:empty") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:admin") return { format: "module", shortCircuit: true, source: `
      const db = globalThis.__refundDb;
      export const getSupabaseAdminClient = () => ({ from(table) {
        if (table === "marketplace_purchases") {
          const f = {};
          const q = { select: () => q, eq: (k, v) => { f[k] = v; return q; },
            then: (ok) => ok({ data: db.purchases.filter((p) => Object.entries(f).every(([k, v]) => p[k] === v)), error: null }) };
          return q;
        }
        if (table === "projects") return { update: (values) => ({ in: (_c, ids) => ({ select: async () => {
          if (db.failUpdate) return { data: null, error: { message: "falha" } };
          db.updates.push({ values, ids });
          return { data: ids.map((id) => ({ id, name: "Site", client_id: "cliente", developer_id: db.dev })), error: null };
        } }) }) };
        return { upsert: async (rows) => { for (const r of rows) if (!db.notifications.has(r.id)) db.notifications.set(r.id, r); return { error: null }; } };
      } });` };
    if (url.startsWith("file:") && url.endsWith(".ts")) {
      const { outputText } = ts.transpileModule(readFileSync(fileURLToPath(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
      return { format: "module", shortCircuit: true, source: outputText };
    }
    return next(url, context);
  },
});

const { cancelRefundedOrderProjects } = await import("../src/lib/mercadopago/marketplace-cart.ts");
// Pedido real já estornado: o id do projeto precisa ser o mesmo criado na entrega.
const ORDER = "50535cc4-158f-45e1-8ce4-76f243e6ae28";
const TEMPLATE = "d621f4df-715e-4f43-b59f-1881c40aaf0b";
const PROJECT = "257b0aa4-f256-5af1-ab69-6fd5f509c739";
const reset = (status, dev = "dev") => { db.purchases = [{ template_id: TEMPLATE, payment_order_id: ORDER, status }]; db.updates = []; db.notifications.clear(); db.failUpdate = false; db.dev = dev; };

test("estorno cancela só o projeto do pedido e avisa cliente e dev uma única vez", async () => {
  reset("refunded");
  await cancelRefundedOrderProjects({ id: ORDER });
  await cancelRefundedOrderProjects({ id: ORDER });
  assert.deepEqual(db.updates[0], { values: { status: "cancelado" }, ids: [PROJECT] });
  assert.deepEqual([...db.notifications.values()].map((n) => n.user_id).sort(), ["cliente", "dev"]);
});

test("compra não estornada não mexe em projeto nenhum", async () => {
  reset("disputed");
  await cancelRefundedOrderProjects({ id: ORDER });
  assert.equal(db.updates.length, 0);
  assert.equal(db.notifications.size, 0);
});

test("sem dev avisa só o cliente, e falha do banco sobe para o webhook tentar de novo", async () => {
  reset("refunded", null);
  await cancelRefundedOrderProjects({ id: ORDER });
  assert.equal(db.notifications.size, 1);
  db.failUpdate = true;
  await assert.rejects(cancelRefundedOrderProjects({ id: ORDER }));
});
