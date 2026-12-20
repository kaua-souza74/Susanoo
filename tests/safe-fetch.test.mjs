import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:empty" };
    if (specifier === "node:dns/promises") return { shortCircuit: true, url: "mock:dns" };
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url === "mock:empty") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:dns") return { format: "module", shortCircuit: true, source: "export const lookup = async (h) => (globalThis.__dns[h] ?? []).map((address) => ({ address }));" };
    return next(url, context);
  },
});
globalThis.__dns = { "site.test": ["93.184.216.34"], "interno.test": ["10.0.0.5"], "misto.test": ["93.184.216.34", "127.0.0.1"], "nuvem.test": ["169.254.169.254"] };
const { isPrivateAddress, assertPublicHttpsUrl, fetchPublicUrl } = await import("../src/lib/safe-fetch.ts");

test("faixas internas são bloqueadas", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ["93.184.216.34", "8.8.8.8", "2606:4700::1111"]) assert.equal(isPrivateAddress(ip), false, ip);
});
test("endereço só passa se todos os IPs forem públicos", async () => {
  await assertPublicHttpsUrl("https://site.test/a.png");
  for (const bad of ["http://site.test/", "https://interno.test/", "https://misto.test/", "https://nuvem.test/", "https://[::1]/", "https://127.0.0.1/", "https://u:p@site.test/", "https://site.test:8443/"]) {
    await assert.rejects(assertPublicHttpsUrl(bad), /blocked_url/, bad);
  }
});
test("redirecionamento para rede interna é barrado", async () => {
  const original = globalThis.fetch; const seen = [];
  globalThis.fetch = async (url, init) => {
    seen.push(String(url)); assert.equal(init.redirect, "manual");
    return String(url).includes("site.test/ok") ? new Response("ok") : new Response(null, { status: 302, headers: { location: String(url).includes("vai-ok") ? "/ok" : "https://nuvem.test/latest/meta-data" } });
  };
  try {
    assert.equal(await (await fetchPublicUrl("https://site.test/vai-ok")).text(), "ok");
    await assert.rejects(fetchPublicUrl("https://site.test/vai-mal"), /blocked_url/);
    assert.ok(!seen.some((u) => u.includes("nuvem")));
  } finally { globalThis.fetch = original; }
});
