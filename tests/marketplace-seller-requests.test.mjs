import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/lib/admin/server") return { shortCircuit: true, url: "mock:seller-admin" };
    if (specifier === "@/lib/request-origin") return { shortCircuit: true, url: "mock:seller-origin" };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:seller-origin") return { shortCircuit: true, format: "module", source: `export const isSameOriginRequest = r => r.headers.get('origin') === new URL(r.url).origin;` };
    if (url === "mock:seller-admin") return { shortCircuit: true, format: "module", source: `
      export async function authorizeAdminRequest(r) {
        return r.headers.get('authorization') === 'Bearer admin-test'
          ? { authorized: true, userId: '10000000-0000-4000-8000-000000000001' }
          : { authorized: false, response: Response.json({error:'Acesso negado'},{status:403}) };
      }
      export const isValidUUID = id => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
      export function getAdminServiceClient() {
        globalThis.sellerServiceCreations++;
        return {
          from(table) {
            const q = {
              select(columns) { globalThis.sellerSelections.push([table,columns]); return q; },
              eq(column,value) { globalThis.sellerFilters.push([column,value]); return q; },
              order() { return q; },
              async limit() { return {data:globalThis.sellerRows,error:globalThis.sellerFailure}; },
              async in() { return {data:[{id:globalThis.sellerTarget,name:'Dev sintético'}],error:null}; }
            }; return q;
          },
          async rpc(name,args) { globalThis.sellerCalls.push([name,args]); return {error:globalThis.sellerFailure}; }
        };
      }
    ` };
    return nextLoad(url, context);
  },
});
const { GET, PATCH } = await import("../src/app/api/admin/marketplace/seller-requests/route.ts");
const target = "20000000-0000-4000-8000-000000000001";
beforeEach(() => {
  Object.assign(globalThis, { sellerTarget: target, sellerRows: [], sellerFailure: null, sellerCalls: [], sellerSelections: [], sellerFilters: [], sellerServiceCreations: 0 });
});
function request(method, body, token = "admin-test", origin = "http://localhost:3000") {
  return new Request("http://localhost:3000/api/admin/marketplace/seller-requests", {
    method, headers: { ...(token ? {authorization:`Bearer ${token}`} : {}), origin, "content-type":"application/json" },
    ...(body === undefined ? {} : {body:JSON.stringify(body)}),
  });
}
test("anonymous and ordinary users cannot list or review; no privileged client is created", async () => {
  for (const token of [null,"client-test","developer-test"]) {
    assert.equal((await GET(request("GET",undefined,token))).status,403);
    assert.equal((await PATCH(request("PATCH",{user_id:target,action:"approve"},token))).status,403);
  }
  assert.equal(globalThis.sellerServiceCreations,0);
});
test("rejects cross-origin review before creating service client", async () => {
  assert.equal((await PATCH(request("PATCH",{user_id:target,action:"approve"},"admin-test","https://external.example"))).status,403);
  assert.equal(globalThis.sellerServiceCreations,0);
});
test("rejects forged actor, unknown fields, invalid IDs, actions and empty update guidance", async () => {
  for (const body of [null,[],{user_id:target,action:"approve",p_actor:target},{user_id:"bad",action:"approve"},{user_id:target,action:"delete"},{user_id:target,action:"needs_update",feedback:" "},{user_id:target,action:"needs_update",feedback:"x".repeat(1001)}]) {
    assert.equal((await PATCH(request("PATCH",body))).status,400);
  }
  assert.equal(globalThis.sellerServiceCreations,0);
});
test("approved review uses authenticated admin identity and single transactional RPC", async () => {
  assert.equal((await PATCH(request("PATCH",{user_id:target,action:"approve"}))).status,200);
  assert.deepEqual(globalThis.sellerCalls,[["review_marketplace_seller_request",{p_user:target,p_actor:"10000000-0000-4000-8000-000000000001",p_action:"approve",p_feedback:null}]]);
});
test("update guidance is trimmed and only confirmed after server success", async () => {
  assert.equal((await PATCH(request("PATCH",{user_id:target,action:"needs_update",feedback:"  Atualize seu portfólio  "}))).status,200);
  assert.equal(globalThis.sellerCalls[0][1].p_feedback,"Atualize seu portfólio");
  globalThis.sellerFailure={code:"22023"};
  const failure=await PATCH(request("PATCH",{user_id:target,action:"approve"}));
  assert.equal(failure.status,409);
  assert.equal((await failure.json()).reviewed,undefined);
});
test("missing schema is unavailable, never empty-success", async () => {
  globalThis.sellerFailure={code:"PGRST205",message:"private database detail"};
  const response=await GET(request("GET"));
  assert.equal(response.status,503);
  assert.doesNotMatch(await response.text(),/private database detail/);
});
test("admin queue projects only necessary data and filters pending requests", async () => {
  globalThis.sellerRows=[{user_id:target,chat_id:target,status:"pending",requested_at:"2026-11-21T00:00:00Z"}];
  const response=await GET(request("GET"));
  assert.equal(response.status,200);
  assert.equal((await response.json()).requests[0].name,"Dev sintético");
  assert.deepEqual(globalThis.sellerFilters,[["status","pending"]]);
  assert.deepEqual(globalThis.sellerSelections,[["marketplace_seller_requests","user_id,chat_id,status,requested_at"],["profiles","id,name"]]);
});
