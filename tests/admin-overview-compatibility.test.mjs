import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import test, { beforeEach } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:overview-server-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:overview-supabase" };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) return nextResolve(pathToFileURL(path.join(root, "src", `${specifier.slice(2)}.ts`)).href, context);
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:overview-server-only") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:overview-supabase") return {
      format: "module", shortCircuit: true,
      source: `export function createClient(url,key) {
        if(key==='synthetic-private')globalThis.__overview.serviceCalls++;
        return {
          auth:{async getUser(token){return {data:{user:token==='h.eyJhYWwiOiJhYWwyIn0.s'?{id:'synthetic-admin',app_metadata:{is_admin:true}}:token==='forged'?{id:'synthetic-client',user_metadata:{is_admin:true,role:'admin'}}:token==='client'?{id:'synthetic-client'}:null},error:null}}},
          from(table){const chain={
            select(columns){globalThis.__overview.lastSelection=columns;return chain},eq(){return chain},or(){return chain},order(){return chain},limit(){return chain},gte(){return chain},
            update(payload){globalThis.__overview.lastUpdate=payload;return chain},
            maybeSingle(){return Promise.resolve({data:globalThis.__overview.updatedRow,error:globalThis.__overview.errors[table]??null})},
            then(resolve,reject){return Promise.resolve({count:globalThis.__overview.counts[table]??0,data:table==='client_interests'?[{segment:'Agro'}]:null,error:globalThis.__overview.errors[table]??null}).then(resolve,reject)}
          };return chain}
        }
      }`,
    };
    return nextLoad(url, context);
  },
});
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://synthetic.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "synthetic-public";
process.env.SUPABASE_SECRET_KEY = "synthetic-private";
const { NextRequest } = await import("next/server.js");
const { GET } = await import("../src/app/api/admin/overview/route.ts");
const { GET: getRequests, PATCH: patchRequest } = await import("../src/app/api/admin/requests/route.ts");
beforeEach(() => {
  globalThis.__overview = { counts: { profiles: 53, projects: 16, tasks: 2 }, errors: {}, serviceCalls: 0 };
});
const request = (token) => new NextRequest("http://localhost/api/admin/overview", { headers: token ? { authorization: `Bearer ${token}` } : {} });

for (const token of [null, "client", "forged", "invalid"]) {
  test(`overview denies ${token ?? "anonymous"} before creating privileged client`, async () => {
    assert.equal((await GET(request(token))).status, 403);
    assert.equal((await getRequests(request(token))).status, 403);
    assert.equal((await patchRequest(request(token))).status, 403);
    assert.equal(globalThis.__overview.serviceCalls, 0);
  });
}
test("trusted admin receives statistics through the authorized server path", async () => {
  const response = await GET(request("h.eyJhYWwiOiJhYWwyIn0.s"));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.json();
  assert.deepEqual(body.stats, { clients: 53, activeProjects: 16, pendingTasks: 2, developers: 53, pendingTemplates: 0 });
  assert.deepEqual(body.clientInterests, [{ segment: "Agro" }]);
  assert.equal(body.interestsAvailable, true);
});
test("only an absent optional survey relation is tolerated", async () => {
  globalThis.__overview.errors.client_interests = { code: "PGRST205", message: "public.client_interests not found" };
  const response = await GET(request("h.eyJhYWwiOiJhYWwyIn0.s"));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).interestsAvailable, false);
});
for (const error of [{ code: "42501", message: "permission denied" }, { code: "PGRST205", message: "another relation not found" }]) {
  test(`survey failure ${error.code}/${error.message} remains an error`, async () => {
    globalThis.__overview.errors.client_interests = error;
    assert.equal((await GET(request("h.eyJhYWwiOiJhYWwyIn0.s"))).status, 500);
  });
}
test("core query errors do not become successful zero counts", async () => {
  globalThis.__overview.errors.projects = { code: "42501", message: "permission denied" };
  const response = await GET(request("h.eyJhYWwiOiJhYWwyIn0.s"));
  assert.equal(response.status, 500);
  assert.equal("stats" in await response.json(), false);
});

const id = "fa900000-0000-4000-8000-000000000001";
const patch = body => new NextRequest("http://localhost/api/admin/requests", {
  method: "PATCH", headers: { authorization: "Bearer h.eyJhYWwiOiJhYWwyIn0.s", "content-type": "application/json" }, body: JSON.stringify(body),
});
test("admin request listing uses explicit client and developer foreign keys", async () => {
  assert.equal((await getRequests(request("h.eyJhYWwiOiJhYWwyIn0.s"))).status, 200);
  assert.match(globalThis.__overview.lastSelection, /profiles!custom_site_requests_client_profile_fkey/);
  assert.match(globalThis.__overview.lastSelection, /profiles!custom_site_requests_preferred_developer_id_fkey/);
});
for (const body of [{ id: "invalid", status: "triage" }, { id, status: "approved" }, { id, status: "triage", client_id: id }, []]) {
  test(`admin request rejects invalid payload ${JSON.stringify(body)}`, async () => {
    assert.equal((await patchRequest(patch(body))).status, 400);
    assert.equal(globalThis.__overview.serviceCalls, 0);
  });
}
test("admin request update persists only status and server timestamp", async () => {
  globalThis.__overview.updatedRow = { id, status: "triage" };
  const response = await patchRequest(patch({ id, status: "triage" }));
  assert.equal(response.status, 200);
  assert.deepEqual(Object.keys(globalThis.__overview.lastUpdate).sort(), ["status", "updated_at"]);
  assert.equal((await response.json()).request.status, "triage");
});
test("admin request persistence failure is not reported as success", async () => {
  globalThis.__overview.errors.custom_site_requests = { code: "42501", message: "denied" };
  assert.equal((await patchRequest(patch({ id, status: "triage" }))).status, 500);
});
test("admin request missing target returns 404", async () => {
  assert.equal((await patchRequest(patch({ id, status: "triage" }))).status, 404);
});
