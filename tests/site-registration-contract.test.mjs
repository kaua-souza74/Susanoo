import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = (relativePath) => readFileSync(path.join(root, relativePath), "utf8");

test("admin project creation uses the authorized API and doesn't insert from the browser", () => {
  const form = source("src/components/AddSiteForm.tsx");
  assert.match(form, /fetch\("\/api\/admin\/projects"/);
  assert.match(form, /client_id:\s*clientId/);
  assert.match(form, /developer_id:\s*developerId\s*\|\|\s*null/);
  assert.doesNotMatch(form, /supabase\.from\(["']projects["']\)\.(insert|update)/);
});

test("admin project route explicitly links the client foreign key and tolerates only the missing optional preview relation", () => {
  const route = source("src/app/api/admin/projects/route.ts");
  assert.match(route, /profiles!projects_client_id_fkey/);
  assert.match(route, /\["42P01",\s*"PGRST205"\]/);
  assert.match(route, /p0c85_project_previews/i);
  assert.match(route, /clientProfile\?\.role !== "client"/);
  assert.match(route, /developerProfile\?\.role !== "developer"/);
});

test("marketplace catalog reads approved templates and does not price products from projects", () => {
  const workspace = source("src/components/workspace/DiscoverWorkspace.tsx");
  const contract = source("src/lib/commerce/catalog-contract.mjs");
  assert.match(workspace, /loadApprovedTemplates\(supabase\)/);
  assert.match(contract, /from\("marketplace_templates"\)/);
  assert.match(contract, /\.eq\("status",\s*"approved"\)/);
  assert.match(workspace, /cover_images/);
  assert.match(workspace, /catalog_source:\s*"marketplace_templates"/);
  assert.doesNotMatch(workspace, /from\('projects'\)\s*\r?\n\s*\.select\('\*'\)\s*\r?\n\s*\.order\('created_at'/);
});

test("public project gallery uses display columns and enters the cart only for gated development simulation", () => {
  const workspace = source("src/components/workspace/DiscoverWorkspace.tsx");
  const galleryQuery = workspace.match(/\.from\("projects"\)\s*\.select\("([^"]+)"\)\s*\.eq\("show_in_gallery",\s*true\)/);
  assert.ok(galleryQuery, "expected a gallery query scoped to show_in_gallery=true");
  assert.deepEqual(galleryQuery[1].split(","), [
    "id", "name", "description", "status", "show_in_gallery", "created_at", "cover_url", "deploy_url", "domain_url", "product_type", "video_url",
  ]);
  assert.match(workspace, /catalog_source:\s*"projects_gallery"/);
  assert.match(workspace, /price:\s*null/);
  assert.match(workspace, /const DEVELOPMENT_SIMULATION = isMarketplaceSimulationEnabled\(process\.env\.NODE_ENV, process\.env\.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES\)/);
  assert.match(workspace, /if \(proj\.catalog_source === "projects_gallery"\)\s*\{\s*if \(DEVELOPMENT_SIMULATION\)\s*\{\s*await addToCart\(\{ id: proj\.id, name: proj\.name, price: null, cover_url: proj\.cover_url, source: "project" \}\);\s*\} else \{/);
  assert.match(workspace, /Este site ainda não possui anúncio comercial com preço cadastrado/);
  assert.match(workspace, /Preço, condições de entrega e especificações comerciais ainda não cadastrados/);
  assert.doesNotMatch(galleryQuery[1], /client_id|developer_id|price|photos|specifications|category/);
});

test("login transport failure resets the form and shows a recoverable message", () => {
  const login = source("src/app/(auth)/login/page.tsx");
  assert.match(login, /signInWithPassword\([\s\S]*?\.catch\(\(\) => null\)/);
  assert.match(login, /Não foi possível conectar ao serviço de autenticação/);
  assert.match(login, /if \(!signInResult\)[\s\S]{0,220}setStatus\("idle"\)/);
});

test("cart does not embed commercial price or photo fields from projects and separates template ids from project_id", () => {
  const cart = source("src/components/CartContext.tsx");
  assert.match(cart, /\.select\("project_id"\)/);
  assert.match(cart, /\.select\("id,name,cover_url"\)/);
  assert.doesNotMatch(cart, /projects\(id,\s*name,\s*price,\s*photos\)/);
  assert.match(cart, /item\.source === "project" && userId/);
  assert.match(cart, /item\.source === "marketplace_template"/);
});

test("developer template submission communicates unsupported specs and installments without auto-publishing", () => {
  const modal = source("src/components/ui/publish-marketplace-modal.tsx");
  assert.match(modal, /specifications:|\{ specifications \}/);
  assert.match(modal, /installments: Number\(installments\)/);
  assert.match(modal, /parseCatalogPrice\(price\)/);
  assert.match(modal, /sem descartar esses campos/);
  assert.match(modal, /marketplace_templates/);
  assert.doesNotMatch(modal, /status:\s*["']approved["']/);
  assert.match(modal, /está em análise/);
  assert.doesNotMatch(modal, /status:\s*["']pending["']/);
});
