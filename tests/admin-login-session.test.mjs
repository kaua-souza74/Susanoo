import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { establishAdminSession } from "../src/lib/admin/session-client.ts";

test("admin login establishes server session with bearer, timeout and no cache", async () => {
  let calls=0;
  await establishAdminSession("synthetic-token",async (url,init) => {
    calls++;
    assert.equal(url,"/api/admin/session");
    assert.equal(init.method,"POST");
    assert.equal(init.headers.Authorization,"Bearer synthetic-token");
    assert.equal(init.cache,"no-store");
    assert.ok(init.signal instanceof AbortSignal);
    return Response.json({authorized:true});
  });
  assert.equal(calls,1);
});
test("no token never calls server", async () => {
  await assert.rejects(establishAdminSession("",async()=>assert.fail("unexpected network")),/sessão expirou/);
});
test("oversized token is rejected before HTTP without exposing its contents", async () => {
  await assert.rejects(establishAdminSession("x".repeat(8193),async()=>assert.fail("unexpected network")),/grandes demais/);
});
test("denial, server failure and malformed success never authorize", async () => {
  for(const response of [Response.json({}, {status:403}), Response.json({}, {status:503}), Response.json({authorized:false}),new Response("invalid")]) {
    await assert.rejects(establishAdminSession("synthetic",async()=>response));
  }
});
test("network failures are not described as invalid password and do not expose tokens", async () => {
  await assert.rejects(establishAdminSession("never-expose",async()=>{throw new Error("never-expose");}), error=>{
    assert.match(error.message,/conectar/); assert.doesNotMatch(error.message,/never-expose|senha/); return true;
  });
});
test("normal login sends admins straight to the authenticator step, before reading profiles", () => {
  const source=readFileSync(new URL("../src/app/(auth)/login/page.tsx",import.meta.url),"utf8");
  const branch=source.indexOf("if (isUserAdmin(user))");
  const profile=source.indexOf('supabase.from("profiles")');
  assert.ok(branch>0 && profile>branch);
  assert.match(source.slice(branch,profile),/window\.location\.assign\("\/admin\/login"\);\s*return;/);
});
test("admin entry has no password form and still requires aal2 before opening the panel", () => {
  const source=readFileSync(new URL("../src/app/(admin-auth)/admin/login/page.tsx",import.meta.url),"utf8");
  assert.doesNotMatch(source,/signInWithPassword|type="password"/);
  assert.match(source,/if \(!session\) \{ window\.location\.replace\("\/login"\); return; \}/);
  assert.match(source,/currentLevel === "aal2"\) \{\s*await establishAdminSession/);
});
