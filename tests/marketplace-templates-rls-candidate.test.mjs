import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("marketplace RLS candidate limits public and developer capabilities", async () => {
  const sql = await read("supabase/candidates/marketplace_templates_rls_candidate.sql");
  assert.match(sql, /alter table public\.marketplace_templates enable row level security/i);
  assert.match(sql, /revoke all privileges on table public\.marketplace_templates from public, anon, authenticated/i);
  assert.match(sql, /for select to anon\s+using \(status = 'approved'\)/i);
  assert.match(sql, /dev_id = \(select auth\.uid\(\)\)[\s\S]*?p\.role = 'developer'/i);
  assert.match(sql, /status = 'pending'/i);
  assert.doesNotMatch(sql, /grant\s+update\s*\([^)]*\)\s+on table public\.marketplace_templates to authenticated/i);
  assert.doesNotMatch(sql, /grant\s+delete\s+on table public\.marketplace_templates to (anon|authenticated)/i);
  assert.match(sql, /p0c11_no_legacy_marketplace_zip[\s\S]*?not convalidated/i);
  assert.match(sql, /grant update \(status\) on table public\.marketplace_templates to service_role/i);
  assert.match(sql, /create table public\.marketplace_seller_authorizations/i);
  assert.match(sql, /create function public\.is_marketplace_seller_authorized\(\)[\s\S]*?security definer[\s\S]*?set search_path = ''[\s\S]*?select auth\.uid\(\)/i);
  assert.match(sql, /revoke all privileges on table public\.marketplace_seller_authorizations from public, anon, authenticated/i);
  assert.match(sql, /grant execute on function public\.is_marketplace_seller_authorized\(\) to authenticated/i);
  assert.match(sql, /select public\.is_marketplace_seller_authorized\(\)/i);
});

test("marketplace SQL assertions cover metadata escalation and roll back fixtures without pgTAP", async () => {
  const sql = await read("supabase/tests/marketplace_templates_rls_candidate.test.sql");
  for (const phrase of ["user_metadata developer profile does not grant seller authority", "metadata self-declaration cannot submit", "admin-granted seller authorization", "seller cannot forge dev_id", "browser admin claim", "service_role"]) {
    assert.ok(sql.includes(phrase), `missing SQL case: ${phrase}`);
  }
  assert.match(sql, /\\set ON_ERROR_STOP on/);
  assert.match(sql, /begin;[\s\S]*rollback;[\s\S]*fixtures/i);
  assert.doesNotMatch(sql, /\bno_plan\s*\(|\bthrows_ok\s*\(|\blives_ok\s*\(/i);
});

test("moderation API keeps server authorization and pending-only conditional updates", async () => {
  const route = await read("src/app/api/admin/marketplace/templates/[id]/route.ts");
  assert.match(route, /authorizeAdminRequest\(request\)/);
  assert.match(route, /getAdminServiceClient\(\)/);
  assert.match(route, /body\.status !== "approved" && body\.status !== "rejected"/);
  assert.match(route, /\.eq\("status", "pending"\)/);
});

test("seller authorization management is admin-only and frontend asks trusted RPC", async () => {
  const route = await read("src/app/api/admin/marketplace/sellers/[id]/route.ts");
  assert.match(route, /authorizeAdminRequest\(request\)/);
  assert.match(route, /getAdminServiceClient\(\)/);
  assert.match(route, /data\?\.role === "developer"/);
  assert.match(route, /granted_by: auth\.userId/);
  assert.match(route, /active: false/);
  const gate = await read("src/components/marketplace/DeveloperMarketplaceSubmission.tsx");
  assert.match(gate, /rpc\("is_marketplace_seller_authorized"\)/);
  assert.doesNotMatch(gate, /from\("profiles"\)[\s\S]*?role/);
});
