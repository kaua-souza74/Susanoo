import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { beforeEach, test } from "node:test";

registerHooks({
  resolve(specifier,context,next) {
    if(specifier==="@/lib/chat/attachments-server")return{url:"mock:attachment-status",shortCircuit:true};
    return next(specifier,context);
  },
  load(url,context,next) {
    if(url==="mock:attachment-status")return{format:"module",shortCircuit:true,source:`
      export const CHAT_ATTACHMENT_BUCKET='chat_attachments_v2';
      export async function authenticateAttachmentRequest(request) {
        if(request.headers.get('authorization')!=='Bearer synthetic')throw Object.assign(new Error('invalid'),{status:401});
        return {service:{
          from(table){globalThis.statusTables.push(table);return{select(){return{async limit(n){if(n!==0)throw Error('Must not read rows');return{data:[],error:globalThis.statusFailure}}}}};},
          storage:{async getBucket(id){if(id!==CHAT_ATTACHMENT_BUCKET)throw Error('wrong bucket');return{data:globalThis.statusBucket,error:null}}}
        }};
      }
    `};
    return next(url,context);
  },
});
const { GET }=await import("../src/app/api/chat/attachments/status/route.ts");
const { createMessageWithPrivateAttachments }=await import("../src/lib/chat/attachments-client.ts");
const originalFetch=globalThis.fetch;
beforeEach(()=>{
  globalThis.statusTables=[]; globalThis.statusFailure=null;
  globalThis.statusBucket={public:false,file_size_limit:5242880,allowed_mime_types:["image/jpeg","image/png","image/webp"]};
  globalThis.fetch=originalFetch;
});
const request=token=>new Request("http://localhost:3000/api/chat/attachments/status",{headers:token?{authorization:`Bearer ${token}`}:{}});
test("preflight denies unauthenticated requests before checking dependencies",async()=>{
  assert.equal((await GET(request(null))).status,401); assert.deepEqual(globalThis.statusTables,[]);
});
test("preflight checks zero rows and requires private Storage with compatible limits",async()=>{
  const response=await GET(request("synthetic")); assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{ready:true}); assert.equal(globalThis.statusTables.length,3);
  for(const bucket of [null,{...globalThis.statusBucket,public:true},{...globalThis.statusBucket,file_size_limit:1},{...globalThis.statusBucket,allowed_mime_types:["video/mp4"]}]){
    globalThis.statusBucket=bucket; assert.equal((await GET(request("synthetic"))).status,503);
  }
});
test("missing schema and permission failures are unavailable, never fallback to public upload",async()=>{
  for(const code of ["PGRST205","42501"]){globalThis.statusFailure={code,message:"internal detail"};const r=await GET(request("synthetic"));assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/internal detail/);}
});
function client(){
  const calls=[];
  return{calls,auth:{async getSession(){return{data:{session:{access_token:"synthetic"}},error:null}}},from(table){calls.push(table);return{insert(message){return{select(){return{async single(){return{data:{id:"message-synthetic",...message},error:null}}}}}}}}};
}
const png=()=>new File([new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])],"synthetic.png",{type:"image/png"});
test("missing attachment service creates no placeholder message or compensation request",async()=>{
  const c=client(); const requests=[];
  globalThis.fetch=async(url)=>{requests.push(url);return Response.json({ready:false,error:"Anexos indisponíveis"},{status:503})};
  await assert.rejects(createMessageWithPrivateAttachments(c,{content:""},[png()]),/Anexos indisponíveis/);
  assert.deepEqual(c.calls,[]); assert.deepEqual(requests,["/api/chat/attachments/status"]);
});
test("text-only sends do not depend on attachment preflight",async()=>{
  const c=client();globalThis.fetch=async()=>assert.fail("unexpected attachment request");
  const result=await createMessageWithPrivateAttachments(c,{content:"Text"},[]);
  assert.equal(result.message.content,"Text");assert.deepEqual(c.calls,["messages"]);
});
test("unsupported video is rejected before any message or upload",async()=>{
  const c=client();globalThis.fetch=async()=>assert.fail("unexpected network");
  await assert.rejects(createMessageWithPrivateAttachments(c,{content:""},[new File(["synthetic"],"video.mp4",{type:"video/mp4"})]),/JPEG, PNG ou WebP/);
  assert.deepEqual(c.calls,[]);
});
test("ready service follows private prepare, signed upload, finalize and private URL sequence",async()=>{
  const c=client(), calls=[];
  const oldXHR=globalThis.XMLHttpRequest;
  globalThis.XMLHttpRequest=class {
    upload={};status=200;
    open(method,url){assert.equal(method,"PUT");assert.equal(url,"https://storage.synthetic.invalid/signed");calls.push("signed-upload");}
    setRequestHeader(name,value){assert.equal(name,"x-upsert");assert.equal(value,"false");}
    send(body){assert.ok(body instanceof FormData);this.onload();}
  };
  globalThis.fetch=async(url)=>{
    calls.push(url);
    if(url.endsWith('/status'))return Response.json({ready:true});
    if(url.endsWith('/prepare'))return Response.json({signed_url:"https://storage.synthetic.invalid/signed"});
    if(url.endsWith('/finalize'))return Response.json({attachment:{id:"attachment-synthetic"}});
    if(url.endsWith('/urls'))return Response.json({urls:[{id:"attachment-synthetic",message_id:"message-synthetic",url:"https://storage.synthetic.invalid/private-view",expires_at:"2099-01-01T00:00:00Z"}]});
    assert.fail("Unexpected route");
  };
  try{
    const result=await createMessageWithPrivateAttachments(c,{content:""},[png()]);
    assert.equal(result.attachments[0].id,"attachment-synthetic");
    assert.deepEqual(calls,["/api/chat/attachments/status","/api/chat/attachments/prepare","signed-upload","/api/chat/attachments/finalize","/api/chat/attachments/urls"]);
  }finally{globalThis.XMLHttpRequest=oldXHR;}
});
test("compensation failure preserves original HTTP error and reports pending cleanup",async()=>{
  const c=client(), calls=[];
  const oldError=console.error;const diagnostics=[];console.error=(...args)=>diagnostics.push(args);
  globalThis.fetch=async(url)=>{calls.push(url);if(url.endsWith('/status'))return Response.json({ready:true});return Response.json({error:url.endsWith('/prepare')?'Reserva indisponível':'Limpeza indisponível'},{status:503});};
  try{
    await assert.rejects(createMessageWithPrivateAttachments(c,{content:""},[png()]),/Reserva indisponível.*HTTP 503.*pendente de limpeza/);
    assert.equal(diagnostics[0][1].reason,"Limpeza indisponível (HTTP 503)");
    assert.equal(calls.filter(url=>url.endsWith('/delete-message')).length,1);
  }finally{console.error=oldError;}
});
