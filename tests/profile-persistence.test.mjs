import assert from "node:assert/strict";
import test from "node:test";
import { persistOwnProfile } from "../src/lib/profile-persistence.mjs";

function fixture(accountError, result={data:{id:"owner"},error:null}) {
  const calls=[];
  const client={auth:{async updateUser(payload){calls.push(["account",payload]);return{error:accountError}}},from(table){calls.push(["table",table]);return{
    update(payload){calls.push(["profile",payload]);return this},eq(key,value){calls.push(["eq",key,value]);return this},select(fields){calls.push(["select",fields]);return this},async maybeSingle(){return result},
  }}};
  return {client,calls};
}
test("profile save requires an authenticated identity before any write",async()=>{
  const {client,calls}=fixture(null);await assert.rejects(persistOwnProfile(client,undefined,{},{}),/sessão expirou/);assert.equal(calls.length,0);
});
test("embedded images and large metadata never reach Auth or profile writes",async()=>{
  for(const metadata of [{avatar_url:"data:image/png;base64,synthetic"},{banner_url:"blob:synthetic"},{bio:"x".repeat(6001)},{bio:"é".repeat(3100)}]) {
    const {client,calls}=fixture(null);
    await assert.rejects(persistOwnProfile(client,"owner",metadata,{}));
    assert.equal(calls.length,0);
  }
});
test("an Auth failure never reports a saved profile",async()=>{
  const {client,calls}=fixture({code:"denied"});await assert.rejects(persistOwnProfile(client,"owner",{name:"Test"},{name:"Test"}),/dados da conta/);assert.equal(calls.length,1);
});
test("RLS, missing schema and zero updated rows cannot appear as successful profile saves",async()=>{
  for(const result of [{data:null,error:{code:"42501"}},{data:null,error:{code:"42703"}},{data:null,error:null},{data:{id:"third"},error:null}]){
    const {client}=fixture(null,result);await assert.rejects(persistOwnProfile(client,"owner",{avatar_url:"https://example.invalid/avatar.jpg"},{avatar_url:"https://example.invalid/avatar.jpg"}),/perfil não pôde ser confirmado/);
  }
});
test("profile image and fields are confirmed through an own-row update",async()=>{
  const {client,calls}=fixture(null);await persistOwnProfile(client,"owner",{banner_url:"https://example.invalid/banner.jpg"},{banner_url:"https://example.invalid/banner.jpg"});
  assert.ok(calls.some(call=>call[0]==="eq"&&call[1]==="id"&&call[2]==="owner"));
  assert.deepEqual(calls.find(call=>call[0]==="select"),["select","id"]);
});
