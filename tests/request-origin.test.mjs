import assert from "node:assert/strict";
import test from "node:test";
import { requestOrigin, isSameOriginRequest } from "../src/lib/request-origin.ts";

test("internal localhost normalization preserves the real browser authority", () => {
  const request = new Request("http://localhost:3000/api/development/purchases", { headers: {host:"127.0.0.1:3000",origin:"http://127.0.0.1:3000"} });
  assert.equal(requestOrigin(request),"http://127.0.0.1:3000");
  assert.equal(isSameOriginRequest(request),true);
});
test("same-origin guard preserves HTTPS, IPv6 and normal request behavior", () => {
  for (const [url,host,origin] of [["https://susanoo.com.br/api/admin/session","susanoo.com.br","https://susanoo.com.br"],["http://localhost:3000/api/admin/session","[::1]:3000","http://[::1]:3000"],["http://localhost:3000/api/admin/session",null,"http://localhost:3000"]]) {
    const request=new Request(url,{headers:{...(host?{host}:{}),origin}});
    assert.equal(isSameOriginRequest(request),true);
  }
});
test("foreign, missing, forged forwarded origins and malformed Host headers fail closed", () => {
  for(const headers of [{host:"127.0.0.1:3000",origin:"https://foreign.invalid"},{host:"127.0.0.1:3000",origin:"http://localhost:3000"},{host:"127.0.0.1:3000","x-forwarded-host":"foreign.invalid",origin:"https://foreign.invalid"},{host:"127.0.0.1:3000"},{host:"attacker@127.0.0.1:3000",origin:"http://127.0.0.1:3000"},{host:"127.0.0.1:3000/path",origin:"http://127.0.0.1:3000"}]) assert.equal(isSameOriginRequest(new Request('http://localhost:3000/api/test',{headers})),false);
});
