import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import test, { beforeEach } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const developer = "22222222-2222-4222-8222-222222222222";
const project = "33333333-3333-4333-8333-333333333333";
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:admin-functional-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:admin-functional-client" };
    if (specifier === "next/server") return next("next/server.js", context);
    if (specifier.startsWith("@/")) return next(pathToFileURL(path.join(root, "src", specifier.slice(2)+".ts")).href,context);
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const base=fileURLToPath(new URL(specifier,context.parentURL));
      if(existsSync(base+".ts")) return next(pathToFileURL(base+".ts").href,context);
    }
    return next(specifier,context);
  },
  load(url,context,next) {
    if(url==="mock:admin-functional-only") return {format:"module",shortCircuit:true,source:"export {};"};
    if(url==="mock:admin-functional-client") return {format:"module",shortCircuit:true,source:`
      export function createClient(_url,key) {
        const s=globalThis.__adminFunctional;
        if(key==='synthetic-service')s.privileged++;
        return {auth:{async getUser(token){return {data:{user: token==='h.eyJhYWwiOiJhYWwyIn0.s'?{id:'11111111-1111-4111-8111-111111111111',app_metadata:{is_admin:true}}:token==='forged'?{id:'${developer}',user_metadata:{is_admin:true}}:null},error:null}}},
          from(table){const q={filters:[],changes:null,
            select(columns){s.selections.push([table,columns]);return this},eq(k,v){this.filters.push([k,v]);return this},order(){return this},is(){return this},gt(){return this},
            upsert(value){this.changes=value;return this},update(value){this.changes=value;return this},
            result(){if(s.fail===table)return {data:null,error:{code:'42501'}};
              if(this.changes){s.writes.push([table,this.changes]);s.tables[table]=[{...(s.tables[table]?.[0]??{}),...this.changes}]}
              return {data:(s.tables[table]??[]).filter(row=>this.filters.every(([k,v])=>row[k]===v)),error:null}},
            then(a,b){return Promise.resolve(this.result()).then(a,b)},maybeSingle(){const r=this.result();return Promise.resolve({...r,data:r.data?.[0]??null})}};return q},
          storage:{from(bucket){return {
            async list(prefix){s.storage.push([bucket,prefix]);return s.storageFail===bucket?{error:{message:s.storageError},data:null}:{error:null,data:s.files[bucket]??[]}},
            async download(name){s.downloads.push([bucket,name]);return {data:new Blob(['synthetic source']),error:null}}
          }}}
        };
      }`};
    return next(url,context);
  },
});
const { NextRequest }=await import("next/server.js");
const { GET:chats }=await import("../src/app/api/admin/chat/route.ts");
const { GET:status,POST:grant,DELETE:revoke }=await import("../src/app/api/admin/marketplace/sellers/[id]/route.ts");
const { GET:files }=await import("../src/app/api/admin/projects/[id]/files/route.ts");
const ctx=id=>({params:Promise.resolve({id})});
function req(url,token="h.eyJhYWwiOiJhYWwyIn0.s",method="GET",origin="http://localhost:3000") {
  return new NextRequest(`http://localhost:3000${url}`,{method,headers:{...(token?{authorization:`Bearer ${token}`} : {}),origin}});
}
beforeEach(()=>{
  process.env.NEXT_PUBLIC_SUPABASE_URL="https://synthetic.invalid";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="synthetic-public";
  process.env.SUPABASE_SECRET_KEY="synthetic-service";
  globalThis.__adminFunctional={privileged:0,selections:[],writes:[],storage:[],downloads:[],fail:null,storageFail:null,storageError:"permission denied",tables:{
    profiles:[{id:developer,role:"developer"}],projects:[{id:project}],chats:[{id:project,name:"Synthetic conversation",type:"support"},{id:developer,name:"Particular",type:"dm",user_id:project,participants:[project,developer]}],support_calls:[],marketplace_seller_authorizations:[],
  },files:{project_files:[{id:"legacy",name:"index.html"},{id:"cover",name:"cover.png"}],project_files_private:[{id:"new",name:"index.html"}]}};
});
for(const token of [null,"forged","expired"]) test(`functional admin endpoints reject ${token??"anonymous"} before creating a privileged client`,async()=>{
  assert.equal((await chats(req('/api/admin/chat',token))).status,403);
  assert.equal((await status(req('/api/admin/marketplace/sellers/x',token),ctx(developer))).status,403);
  assert.equal((await files(req('/api/admin/projects/x/files',token),ctx(project))).status,403);
  assert.equal(globalThis.__adminFunctional.privileged,0);
});
test("trusted administrator lists chats; backend failure remains an explicit failure",async()=>{
  const ids=async()=>(await (await chats(req('/api/admin/chat'))).json()).chats.map(chat=>chat.id);
  assert.deepEqual(await ids(),[project],'conversa particular fica de fora');
  globalThis.__adminFunctional.tables.support_calls=[{chat_id:developer}];
  assert.deepEqual(await ids(),[project,developer],'aparece quando chamam a Susanoo');
  globalThis.__adminFunctional.fail="support_calls";
  assert.equal((await chats(req('/api/admin/chat'))).status,500);
  globalThis.__adminFunctional.fail="chats";
  assert.equal((await chats(req('/api/admin/chat'))).status,503);
});
test("seller authority requires a manual admin grant; foreign origin and client profiles cannot grant",async()=>{
  const url=`/api/admin/marketplace/sellers/${developer}`;
  assert.equal((await (await status(req(url),ctx(developer))).json()).authorized,false);
  assert.equal((await grant(req(url,"h.eyJhYWwiOiJhYWwyIn0.s","POST","https://foreign.invalid"),ctx(developer))).status,403);
  assert.equal(globalThis.__adminFunctional.writes.length,0);
  assert.equal((await grant(req(url,"h.eyJhYWwiOiJhYWwyIn0.s","POST"),ctx(developer))).status,200);
  const write=globalThis.__adminFunctional.writes[0][1];
  assert.equal(write.user_id,developer);assert.equal(write.active,true);
  assert.equal(write.granted_by,"11111111-1111-4111-8111-111111111111");
  assert.equal((await revoke(req(url,"h.eyJhYWwiOiJhYWwyIn0.s","DELETE"),ctx(developer))).status,200);
  assert.equal(globalThis.__adminFunctional.writes[1][1].active,false);
  globalThis.__adminFunctional.tables.profiles[0].role="client";
  assert.equal((await grant(req(url,"h.eyJhYWwiOiJhYWwyIn0.s","POST"),ctx(developer))).status,409);
});
test("missing seller authorization schema cannot masquerade as a successful grant or status",async()=>{
  globalThis.__adminFunctional.fail="marketplace_seller_authorizations";
  assert.equal((await status(req('/api/admin/marketplace/sellers/x'),ctx(developer))).status,503);
  assert.equal((await grant(req('/api/admin/marketplace/sellers/x',"h.eyJhYWwiOiJhYWwyIn0.s","POST"),ctx(developer))).status,500);
});
test("source listing preserves legacy files and prefers private replacements without changing storage",async()=>{
  const response=await files(req(`/api/admin/projects/${project}/files`),ctx(project));
  assert.equal(response.status,200);
  const result=await response.json();
  assert.deepEqual(result.files,[{name:"index.html",bucket:"project_files_private",legacy:false},{name:"cover.png",bucket:"project_files",legacy:true}]);
  assert.ok(globalThis.__adminFunctional.storage.every(([,prefix])=>prefix===project));
  assert.equal(globalThis.__adminFunctional.writes.length,0);
});
test("source routes reject path traversal and unknown buckets, report errors, and never inline HTML",async()=>{
  for(const query of ["?bucket=avatars&name=file","?bucket=project_files&name=../private","?bucket=project_files&name=sub/file"]) assert.equal((await files(req(`/api/admin/projects/${project}/files${query}`),ctx(project))).status,400);
  assert.equal(globalThis.__adminFunctional.downloads.length,0);
  const response=await files(req(`/api/admin/projects/${project}/files?bucket=project_files&name=index.html`),ctx(project));
  assert.equal(response.headers.get('content-type'),'application/octet-stream');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  globalThis.__adminFunctional.storageFail="project_files_private";
  assert.equal((await files(req(`/api/admin/projects/${project}/files`),ctx(project))).status,503);
  globalThis.__adminFunctional.storageError="Bucket not found";
  const legacy=await files(req(`/api/admin/projects/${project}/files`),ctx(project));
  assert.equal(legacy.status,200);assert.equal((await legacy.json()).uploadsAvailable,false);
});
