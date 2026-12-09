import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relativePath) => readFile(path.join(root, relativePath), "utf8");

test("legacy dashboard checkout cannot collect or simulate card payment", async () => {
  const page = await read("src/app/dashboard/checkout/page.tsx");

  for (const forbidden of [
    "cardNumber",
    "cardCVC",
    "cardExpiry",
    'type="text"',
    'from("projects").insert',
    "Pagamento Aprovado",
    "setTimeout",
    "const total =",
    "useCart",
    "Confirmar Pagamento",
  ]) {
    assert.equal(page.includes(forbidden), false, `legacy checkout still contains ${forbidden}`);
  }

  assert.match(page, /Checkout temporariamente indisponível/);
  assert.match(page, /Nenhum pagamento será simulado ou confirmado/);
  assert.match(page, /href="\/marketplace"/);
});

test("marketplace route renders the real marketplace without redirecting clients", async () => {
  const page = await read("src/app/marketplace/page.tsx");
  const gate = await read("src/app/marketplace/MarketplaceRoleGate.tsx");
  const marketplace = await read("src/components/marketplace/MarketplacePage.tsx");
  const workspaceView = await read("src/components/workspace/DiscoverWorkspace.tsx");
  const dashboard = await read("src/app/dashboard/page.tsx");
  const dashboardGate = await read("src/app/dashboard/DashboardRoleGate.tsx");
  const destinations = await read("src/lib/commerce/marketplace-route.ts");
  assert.match(page, /MarketplaceRoleGate/);
  assert.match(gate, /getMarketplaceRoleDestination\("admin"\)/);
  assert.match(gate, /getMarketplaceRoleDestination\("developer"\)/);
  assert.match(gate, /<MarketplacePage\s*\/>/);
  assert.match(gate, /@\/components\/marketplace\/MarketplacePage/);
  assert.match(marketplace, /DiscoverWorkspace mode="marketplace"/);
  assert.match(dashboard, /DashboardRoleGate/);
  assert.match(await read("src/components/dashboard/DeveloperDashboardPage.tsx"), /DiscoverWorkspace mode="developer-dashboard"/);
  assert.match(workspaceView, /type DiscoverMode/);
  assert.match(dashboardGate, /DeveloperDashboardPage/);
  assert.match(dashboardGate, /role !== "developer"/);
  assert.match(dashboardGate, /router\.replace\("\/login"\)/);
  assert.match(dashboardGate, /router\.replace\("\/marketplace"\)/);
  assert.match(destinations, /case "client":\s*return "\/marketplace"/);
  assert.match(destinations, /case "developer":\s*return "\/dashboard"/);
  assert.match(destinations, /case "admin":\s*return "\/admin"/);
  assert.doesNotMatch(page, /redirect\("\/dashboard"\)/);
  assert.doesNotMatch(gate, /router\.replace\("\/marketplace"\)/);
});

test("primary navigation routes Marketplace and Dashboard by account type", async () => {
  const layout = await read("src/app/dashboard/layout.tsx");
  const projects = await read("src/components/workspace/ProjectsPage.tsx");
  const timeline = await read("src/components/workspace/TimelinePage.tsx");
  const requests = await read("src/components/workspace/RequestsPage.tsx");
  assert.match(layout, /label="Dashboard"[^\n]*href="\/dashboard"/);
  assert.match(layout, /label="Marketplace"[^\n]*active=\{pathname === "\/marketplace"\} href="\/marketplace"/);
  assert.match(layout, /userType === "Desenvolvedor" \? "\/dashboard" : "\/marketplace"/);
  assert.match(projects, /router\.push\(isDeveloper \? '\/dashboard' : '\/marketplace'\)/);
  assert.match(timeline, /router\.push\(workspaceRole === "client" \? "\/marketplace" : "\/dashboard"\)/);
  assert.match(requests, /href="\/marketplace\?customRequest=1"/);
});

test("completed login and welcome send each role to its approved route", async () => {
  const login = await read("src/app/(auth)/login/page.tsx");
  const welcome = await read("src/app/welcome/page.tsx");
  assert.match(login, /normalizeProfileRole\(accountProfile\?\.role\)/);
  assert.match(login, /getMarketplaceRoleDestination\(isUserAdmin\(user\) \? "admin" : resolvedRole\)/);
  assert.match(welcome, /normalizeProfileRole\(accountProfile\?\.role\)/);
  assert.match(welcome, /getMarketplaceRoleDestination\(isUserAdmin\(user\) \? "admin" : normalizeProfileRole/);
});

test("marketplace publish keeps ZIP files private and leaves approval to the server", async () => {
  const modal = await read("src/components/ui/publish-marketplace-modal.tsx");
  const insertStart = modal.indexOf('from("marketplace_templates").insert({');
  assert.notEqual(insertStart, -1);
  const insertEnd = modal.indexOf("});", insertStart);
  const insertPayload = modal.slice(insertStart, insertEnd);
  const zipFlowStart = modal.indexOf("let zipStoragePath:");
  const zipFlowEnd = modal.indexOf('from("marketplace_templates").insert({', zipFlowStart);
  const zipFlow = modal.slice(zipFlowStart, zipFlowEnd);

  assert.match(modal, /from\("marketplace-deliveries"\)\.upload\(zipStoragePath, zipFile\)/);
  assert.match(modal, /zipStoragePath = `\$\{session\.user\.id\}\/\$\{crypto\.randomUUID\(\)\}\.zip`/);
  assert.match(insertPayload, /zip_url: zipStoragePath/);
  assert.doesNotMatch(insertPayload, /status\s*:/);
  assert.doesNotMatch(zipFlow, /marketplace_zips\/|getPublicUrl|project_files/);
});

test("Migration A only expands the private delivery bucket and Storage policies", async () => {
  const migration = await read("supabase/migrations/20260922140000_commerce_phase_1a_expand_private_deliveries.sql");
  assert.match(migration, /values \('marketplace-deliveries', 'marketplace-deliveries', false, 104857600\)/i);
  assert.match(migration, /bucket_is_public/i);
  assert.match(migration, /marketplace-deliveries exists as public/i);
  assert.match(migration, /file_size_limit/i);
  assert.match(migration, /on storage\.objects for select to authenticated/i);
  assert.match(migration, /on storage\.objects for insert to authenticated/i);
  assert.match(migration, /on storage\.objects for delete to authenticated/i);
  assert.doesNotMatch(migration, /public\.(marketplace_templates|marketplace_purchases|cart_items)/i);
  assert.doesNotMatch(migration, /for update/i);
});

test("Migration B preflights legacy state and hardens marketplace templates", async () => {
  const migration = await read("supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql");
  const anonSelect = migration.match(/grant select \(([\s\S]*?)\) on table public\.marketplace_templates to anon, authenticated;/i);

  assert.ok(anonSelect, "expected a column-limited public template SELECT grant");
  assert.doesNotMatch(anonSelect[1], /github_url|zip_url/i);
  assert.match(migration, /revoke all privileges on table public\.marketplace_templates from public, anon, authenticated/i);
  assert.match(migration, /on public\.marketplace_templates for select to anon\s+using \(status = 'approved'\)/i);
  assert.match(migration, /dev_id = \(select auth\.uid\(\)\)[\s\S]*?status = 'pending'/i);
  assert.match(migration, /p\.role = 'developer'/i);
  assert.doesNotMatch(migration, /alter table public\.marketplace_templates[\s\S]*?alter column price/i);
});

test("purchases are owner-readable only and have no client write policies", async () => {
  const migration = await read("supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql");
  const purchasePolicies = migration.match(/create policy marketplace_purchases_[\s\S]*?;/gi) ?? [];

  assert.equal(purchasePolicies.length, 1);
  assert.match(purchasePolicies[0], /for select to authenticated/i);
  assert.match(purchasePolicies[0], /buyer_id = \(select auth\.uid\(\)\)/);
  assert.match(purchasePolicies[0], /dev_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /revoke all privileges on table public\.marketplace_purchases from public, anon, authenticated/i);
  assert.doesNotMatch(migration, /grant (insert|update|delete)[^;]*marketplace_purchases/i);
});

test("cart access is owner-scoped and constrained to references, not price", async () => {
  const migration = await read("supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql");
  assert.match(migration, /alter column user_id set not null/i);
  assert.match(migration, /alter column project_id set not null/i);
  assert.match(migration, /cart_items_owner_read[\s\S]*?user_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /cart_items_owner_insert[\s\S]*?with check \(user_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(migration, /cart_items_owner_delete[\s\S]*?user_id = \(select auth\.uid\(\)\)/i);
  const cartRules = migration.slice(migration.indexOf("-- Cart rows contain references only"));
  assert.doesNotMatch(cartRules, /grant update[^;]*cart_items/i);
  assert.doesNotMatch(cartRules, /\bprice\b|amount_cents/i);
});

test("ZIP object delivery uses a private owner-scoped bucket", async () => {
  const migration = await read("supabase/migrations/20260922140000_commerce_phase_1a_expand_private_deliveries.sql");
  assert.match(migration, /values \('marketplace-deliveries', 'marketplace-deliveries', false/i);
  assert.match(migration, /bucket_id = 'marketplace-deliveries'[\s\S]*?storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/i);
  assert.match(migration, /on storage\.objects for insert to authenticated/i);
  assert.match(migration, /on storage\.objects for select to authenticated/i);
  assert.match(migration, /on storage\.objects for delete to authenticated/i);
  assert.doesNotMatch(migration, /on storage\.objects for update/i);
});

test("Migration B aborts before contract on public ZIPs and null cart references", async () => {
  const migration = await read("supabase/migrations/20260922140100_commerce_phase_1a_contract_marketplace_rls.sql");
  assert.match(migration, /private delivery bucket is missing or misconfigured/i);
  assert.match(migration, /marketplace_templates\.status must default to pending/i);
  assert.match(migration, /marketplace_zips/i);
  assert.match(migration, /cart_items[\s\S]*?user_id is null or project_id is null/i);
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /drop policy %I on %I\.%I/i);
});

test("replaced monolithic migration is not left executable", async () => {
  const files = await (await import("node:fs/promises")).readdir(path.join(root, "supabase/migrations"));
  assert.equal(files.includes("20260922120000_commerce_phase_1a_marketplace_rls.sql"), false);
});
