import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) => specifier === "server-only" ? { shortCircuit: true, url: "mock:empty" } : next(specifier, context),
  load: (url, context, next) => url === "mock:empty" ? { format: "module", shortCircuit: true, source: "export {};" } : next(url, context),
});
const { domainBalanceCents, isIsoDate, planState, SITE_PLANS, todayInBrazil } = await import("../src/lib/site-plans.ts");
const { adminMayReadChat, adminMayReadProject } = await import("../src/lib/chat/support-access.ts");
const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("preços e ajustes dos planos", () => {
  assert.deepEqual(Object.values(SITE_PLANS).map((p) => [p.priceCents, p.adjustments, p.domain]), [[3999, 0, false], [4999, 2, false], [5999, 5, true]]);
});
test("atraso tem 7 dias de tolerância", () => {
  const plan = { paid_until: "2027-01-10", off_air: false, cancelled_at: null };
  assert.deepEqual(["2027-01-10", "2027-01-11", "2027-01-17", "2027-01-18"].map((d) => planState(plan, d)), ["ok", "grace", "grace", "overdue"]);
  assert.equal(planState({ ...plan, off_air: true }, "2027-01-18"), "off_air");
  assert.equal(planState({ ...plan, cancelled_at: "2027-01-01" }, "2027-01-18"), "cancelled");
});
test("sair do Completo cobra só a parte do domínio que falta", () => {
  const plan = { domain_cost_cents: 4000, domain_paid_on: "2027-01-10", started_on: "2027-01-10" };
  assert.equal(domainBalanceCents(plan, "2027-01-17"), 0, "arrependimento não paga nada");
  assert.equal(domainBalanceCents(plan, "2027-02-09"), 3667);
  assert.equal(domainBalanceCents(plan, "2027-07-09"), 2000, "seis meses usados, igual ao exemplo dos termos");
  assert.equal(domainBalanceCents(plan, "2028-01-10"), 0);
  assert.equal(domainBalanceCents({ ...plan, domain_cost_cents: 0, domain_paid_on: null }, "2027-05-01"), 0);
});
test("datas inválidas não passam e o dia é o de Brasília", () => {
  assert.deepEqual(["2027-02-28", "2027-02-30", "x", null].map(isIsoDate), [true, false, false, false]);
  assert.equal(todayInBrazil(new Date("2027-01-01T01:00:00Z")), "2026-12-31");
});
test("admin só lê conversa particular com chamado aberto", () => {
  const dm = { id: "c1", type: "dm", user_id: "cli", participants: ["cli", "dev"] };
  assert.equal(adminMayReadChat(dm, "adm", []), false);
  assert.equal(adminMayReadChat(dm, "adm", [{ chat_id: "outro" }]), false);
  assert.equal(adminMayReadChat(dm, "adm", [{ chat_id: "c1" }]), true);
  assert.equal(adminMayReadChat({ ...dm, participants: ["cli", "adm"] }, "adm", []), true);
  assert.equal(adminMayReadChat({ ...dm, type: "support" }, "adm", []), true);
  const project = { id: "p1", client_id: "cli", developer_id: "dev" };
  assert.equal(adminMayReadProject(project, "adm", []), false);
  assert.equal(adminMayReadProject(project, "adm", [{ project_id: "p1" }]), true);
  assert.equal(adminMayReadProject({ ...project, developer_id: null }, "adm", []), true);
});
test("nenhuma rota libera conversa só por ser admin", async () => {
  for (const path of ["src/lib/chat/attachments-server.ts", "src/app/api/admin/chat/route.ts", "src/app/api/admin/chat/[id]/route.ts", "src/app/api/admin/clients/[id]/export/route.ts", "src/app/api/ai-summary/route.ts"]) {
    assert.match(await read(path), /adminMayRead(Chat|Project)/, path);
  }
  assert.doesNotMatch(await read("src/lib/chat/attachments-server.ts"), /if \(isUserAdmin\(user\)\) return/);
});
test("textos legais: reembolso, sem rascunho e acordo na versão do banco", async () => {
  const pages = await Promise.all(["termos", "privacidade", "acordo-desenvolvedor"].map((p) => read(`src/app/${p}/page.tsx`)));
  for (const page of pages) assert.match(page, /16 anos ou mais/);
  for (const page of pages) assert.doesNotMatch(page, /minuta|deve confirmar|a definir|antes da publicação/i);
  assert.match(pages[0], /artigo 49/);
  const { DEVELOPER_AGREEMENT_VERSION } = await import("../src/lib/legal/versions.ts");
  assert.ok((await read("supabase/migrations/20261231120000_support_calls_plans_refunds.sql")).includes(`'${DEVELOPER_AGREEMENT_VERSION}'`));
});
