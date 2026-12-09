import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { loadApprovedTemplates, parseCatalogPrice, parseSpecifications } from "../src/lib/commerce/catalog-contract.mjs";
import { loadVisibleNotifications, markOwnNotificationRead } from "../src/lib/notifications.mjs";
import { favoriteIdentity, loadLikedProjects, setProjectLike } from "../src/lib/profile-social.mjs";

const owner = "11111111-1111-4111-8111-111111111111";
const item = "22222222-2222-4222-8222-222222222222";
function sdk(respond) {
  const calls = [];
  const client = createClient("https://synthetic.invalid", "synthetic-public", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (input, init) => {
      const call = { url: new URL(String(input)), method: init.method, headers: new Headers(init.headers), body: init.body ? JSON.parse(init.body) : null };
      calls.push(call);
      return respond(call, calls.length);
    } },
  });
  return { client, calls };
}

test("commercial price accepts Brazilian decimals without silently converting 22 reais to zero", () => {
  for (const [input, expected] of [["22",22],["22,50",22.5],["22.50",22.5],["1.234,56",1234.56],["1.234",1234],["0",0]]) assert.equal(parseCatalogPrice(input), expected);
  for (const input of ["", "-22", "NaN", "22 reais", "22,555", "12.34,56", "99999999999999"]) assert.equal(parseCatalogPrice(input), null);
});
test("specifications preserve labels and contents, rejecting incomplete and excessive fields", () => {
  assert.deepEqual(parseSpecifications(" Stack: Next.js\nEntrega: código: completo\n"), [{ label: "Stack", val: "Next.js" }, { label: "Entrega", val: "código: completo" }]);
  for (const input of ["sem separador", "Nome:", ":conteúdo", "x".repeat(81)+":valor", "Nome:"+"x".repeat(501), Array(21).fill("A:B").join("\n")]) assert.throws(() => parseSpecifications(input));
});
test("catalog fallback is limited to absent additive fields; core schema and authorization errors remain errors", async () => {
  for (const code of ["42703", "PGRST204"]) {
    const { client, calls } = sdk((_call,n) => n === 1 ? Response.json({ code, message: "specifications does not exist" }, { status: 400 }) : Response.json([{ id: item, price: 22 }]));
    const result = await loadApprovedTemplates(client);
    assert.equal(result.data[0].price,22);
    assert.equal(calls.length,2);
    assert.ok(calls.every(call => call.url.searchParams.get("status") === "eq.approved"));
    assert.ok(calls.every(call => !/zip_url|github_url/.test(call.url.searchParams.get("select"))));
    assert.doesNotMatch(calls[1].url.searchParams.get("select"), /specifications|installments/);
  }
  for (const [code,message] of [["42501","specifications denied"],["42703","price absent"],["PGRST205","table missing"]]) {
    const {client,calls}=sdk(()=>Response.json({code,message},{status:400}));
    assert.equal((await loadApprovedTemplates(client)).error.code,code);
    assert.equal(calls.length,1);
  }
});
test("notifications distinguish read failure, own rows and broadcasts without exposing other users", async () => {
  const {client,calls}=sdk(()=>Response.json([{ id:item,user_id:owner },{ id:"broadcast",user_id:null },{ id:"third",user_id:"third" }]));
  assert.deepEqual((await loadVisibleNotifications(client,owner)).map(row=>row.id),[item,"broadcast"]);
  assert.equal(calls[0].url.searchParams.get("select"),"id,title,content,type,read,user_id,created_at");
  assert.match(calls[0].url.searchParams.get("or"), /user_id.is.null/);
  const denied=sdk(()=>Response.json({code:"42501"},{status:403}));
  await assert.rejects(loadVisibleNotifications(denied.client,owner),/carregar/);
});
test("marking a notification read changes only read and confirms an own-row identity", async () => {
  const {client,calls}=sdk(()=>Response.json([{id:item}]));
  await markOwnNotificationRead(client,owner,item);
  assert.equal(calls[0].method,"PATCH");
  assert.deepEqual(calls[0].body,{read:true});
  assert.equal(calls[0].url.searchParams.get("user_id"),`eq.${owner}`);
  for (const response of [[],[{id:"other"}]]) {
    const denied=sdk(()=>Response.json(response));
    await assert.rejects(markOwnNotificationRead(denied.client,owner,item),/Não foi possível/);
  }
});
test("project and template favorites retain distinct identities and minimal mutations", async () => {
  const {client,calls}=sdk((_call,n)=>n===1 ? new Response(null,{status:201}) : Response.json([{template_id:item}]));
  assert.equal(await setProjectLike(client,owner,item,false,"marketplace_template"),true);
  assert.deepEqual(calls[0].body,{user_id:owner,template_id:item});
  assert.ok(!calls[0].headers.get("prefer")?.includes("representation"));
  assert.equal(calls[1].url.searchParams.get("select"),"template_id");
  assert.notEqual(favoriteIdentity({id:item}),favoriteIdentity({id:item,catalog_source:"marketplace_templates"}));
});
test("favorites list tolerates only a missing optional template relationship before cutover", async () => {
  for (const code of ["PGRST200","PGRST204","42703","42501"]) {
    const {client}=sdk((_call,n)=>n===1 ? Response.json([{project:{id:item,name:"Saved project"}}]) : Response.json({code,message:"likes_template_id_fkey is absent"},{status:400}));
    if(code==="42501") await assert.rejects(loadLikedProjects(client,owner),/produtos favoritados/);
    else assert.equal((await loadLikedProjects(client,owner))[0].name,"Saved project");
  }
});
