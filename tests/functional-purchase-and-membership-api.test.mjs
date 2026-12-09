import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import test, { beforeEach } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const owner = "11111111-1111-4111-8111-111111111111";
const developer = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333";
const otherProject = "44444444-4444-4444-8444-444444444444";
const template = "55555555-5555-4555-8555-555555555555";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:functional-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:functional-client" };
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/")) {
      const base = path.join(root, "src", specifier.slice(2));
      for (const suffix of ["", ".ts", ".mjs"]) if (existsSync(base + suffix)) return next(pathToFileURL(base + suffix).href, context);
    }
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      if (existsSync(base + ".ts")) return next(pathToFileURL(base + ".ts").href, context);
    }
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "mock:functional-only") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:functional-client") return { format: "module", shortCircuit: true, source: `
      class Query {
        constructor(table,userId,privileged){this.table=table;this.userId=userId;this.privileged=privileged;this.filters=[];this.write=null;}
        select(columns){globalThis.__functional.selections.push([this.table,columns]);return this}
        eq(column,value){this.filters.push(row=>row[column]===value);return this}
        in(column,values){this.filters.push(row=>values.includes(row[column]));return this}
        order(){return this}
        insert(rows){this.write=Array.isArray(rows)?rows:[rows];return this}
        result(){
          const state=globalThis.__functional;
          if(state.failure===this.table)return {data:null,error:{code:'42501'}};
          const rows=state.tables[this.table]??[];
          if(this.write){
            if(this.table!=='projects'||this.privileged)throw new Error('unexpected privileged/financial write');
            if(this.write.some(row=>row.client_id!==this.userId||row.developer_id!==null||row.show_in_gallery!==false))return {data:null,error:{code:'42501'}};
            if(this.write.some(row=>rows.some(prior=>row.id===prior.id)))return {data:null,error:{code:'23505'}};
            rows.push(...structuredClone(this.write));state.writes.push(...structuredClone(this.write));return {data:null,error:null};
          }
          return {data:rows.filter(row=>this.filters.every(fn=>fn(row))),error:null};
        }
        then(resolve,reject){return Promise.resolve(this.result()).then(resolve,reject)}
        maybeSingle(){const result=this.result();return Promise.resolve({...result,data:result.data?.[0]??null})}
      }
      export function createClient(_url,key,options){
        const privileged=key==='synthetic-service';
        if(privileged)globalThis.__functional.serviceClients++;
        const token=options?.global?.headers?.Authorization?.replace('Bearer ','');
        const users={client:{id:'${owner}'},developer:{id:'${developer}'},third:{id:'66666666-6666-4666-8666-666666666666'},forged:{id:'66666666-6666-4666-8666-666666666666',user_metadata:{is_admin:true}}};
        return {auth:{async getUser(passedToken){return {data:{user:users[passedToken]??null},error:null}}},from(table){return new Query(table,users[token]?.id,privileged)}};
      }
    ` };
    return next(url, context);
  },
});

const { POST } = await import("../src/app/api/development/purchases/route.ts");
const { GET } = await import("../src/app/api/work-items/route.ts");
beforeEach(() => {
  process.env.NODE_ENV = "development";
  process.env.SUSANOO_DEV_BUSINESS_WRITES = "true";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://dgbubqnzzttdkmlnifsa.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "synthetic-public";
  process.env.SUPABASE_SECRET_KEY = "synthetic-service";
  globalThis.__functional = { serviceClients: 0, writes: [], selections: [], failure: null, tables: {
    projects: [{ id: project, name: "Persisted site", client_id: owner, developer_id: developer, show_in_gallery: true, cover_url: null }, { id: otherProject, name: "Other", client_id: "77777777-7777-4777-8777-777777777777", developer_id: null, show_in_gallery: true }],
    marketplace_templates: [{ id: template, name: "Template", status: "approved", price: "22.00", cover_images: [] }],
    tasks: [{ id: "task", project_id: project, status: "done" }, { id: "secret-task", project_id: otherProject, status: "doing" }],
    timeline_steps: [{ id: "step", project_id: project, title: "Stage" }, { id: "secret-stage", project_id: otherProject }],
  } };
});
const request = (token, body = { items: [{ id: project, source: "project" }] }, extras = {}) => new Request("http://localhost:3000/api/development/purchases", {
  method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000", ...(token ? { authorization: `Bearer ${token}` } : {}), ...extras }, body: JSON.stringify(body),
});
const read = (token, ids = project, mode = "details") => new Request(`http://localhost:3000/api/work-items?projectIds=${ids}&mode=${mode}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

test("manual simulated purchase creates owned operational projects and retries do not duplicate them", async () => {
  const response = await POST(request("client"));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.simulated, true); assert.equal(result.paymentProcessed, false);
  assert.equal(result.projectIds.length, 1);
  const created = globalThis.__functional.writes[0];
  assert.equal(created.client_id, owner); assert.equal(created.name, "Persisted site");
  assert.equal(created.developer_id, null); assert.equal(created.show_in_gallery, false);
  assert.match(created.description, /Simulação de compra local, sem pagamento/);
  assert.equal((await POST(request("client"))).status, 200);
  assert.equal(globalThis.__functional.writes.length, 1);
  assert.equal(globalThis.__functional.serviceClients, 0, "purchase never bypasses project RLS");
});

test("simulated template purchase uses persisted identity and leaves financial tables untouched", async () => {
  assert.equal((await POST(request("client", { items: [{ id: template, source: "marketplace_template" }] }))).status, 200);
  assert.equal(globalThis.__functional.writes[0].name, "Template");
  assert.ok(globalThis.__functional.selections.every(([table]) => !["payment_orders", "marketplace_purchases"].includes(table)));
});

for (const token of [null, "expired"]) test(`purchase and work-item reads reject ${token ?? "anonymous"}`, async () => {
  assert.equal((await POST(request(token))).status, 401);
  assert.equal((await GET(read(token))).status, 401);
  assert.equal(globalThis.__functional.writes.length, 0);
  assert.equal(globalThis.__functional.serviceClients, 0);
});

for (const body of [{ items: [] }, { items: [{}] }, { items: [{ id: project, source: "project", price: 0 }] }, { items: [{ id: project, source: "project" }], client_id: developer }, { items: [{ id: project, source: "commerce" }] }]) test(`purchase rejects forged payload ${JSON.stringify(body)}`, async () => {
  assert.equal((await POST(request("client", body))).status, 400);
  assert.equal(globalThis.__functional.writes.length, 0);
});

test("purchase local-only gate fails closed in Production, without flag, with foreign Origin, or another Supabase", async () => {
  process.env.NODE_ENV = "production"; assert.equal((await POST(request("client"))).status, 404);
  process.env.NODE_ENV = "development"; process.env.SUSANOO_DEV_BUSINESS_WRITES = "false"; assert.equal((await POST(request("client"))).status, 404);
  process.env.SUSANOO_DEV_BUSINESS_WRITES = "true"; assert.equal((await POST(request("client", undefined, { origin: "https://attacker.test" }))).status, 403);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://another-project.supabase.co"; assert.equal((await POST(request("client"))).status, 503);
  assert.equal(globalThis.__functional.writes.length, 0);
});

test("persistence rejection never becomes simulated purchase success", async () => {
  globalThis.__functional.failure = "projects";
  assert.equal((await POST(request("client"))).status, 500);
  assert.equal(globalThis.__functional.writes.length, 0);
});

for (const token of ["client", "developer"]) test(`verified ${token} reads only directly assigned project work items in Production too`, async () => {
  process.env.NODE_ENV = "production";
  const response = await GET(read(token));
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.deepEqual(data.tasks.map(item => item.id), ["task"]);
  assert.deepEqual(data.timeline_steps.map(item => item.id), ["step"]);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

for (const token of ["third", "forged"]) test(`${token} cannot read work items just because the project is public in the gallery`, async () => {
  assert.equal((await GET(read(token))).status, 403);
  assert.equal(globalThis.__functional.serviceClients, 0);
});

test("one unauthorized project denies the entire batch before a privileged client exists", async () => {
  assert.equal((await GET(read("client", `${project},${otherProject}`))).status, 403);
  assert.equal(globalThis.__functional.serviceClients, 0);
});

test("work-item query rejects invalid identity and mode, and preserves DB errors", async () => {
  assert.equal((await GET(read("client", "invalid"))).status, 400);
  assert.equal((await GET(read("client", project, "arbitrary"))).status, 400);
  globalThis.__functional.failure = "tasks";
  assert.equal((await GET(read("client"))).status, 503);
});
