import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFile(path.join(root, file), "utf8");

test("shared workspace URLs exist at the top level and reuse extracted pages", async () => {
  const routes = [
    ["chat", "ChatPage"],
    ["profile", "ProfilePage"],
    ["projects", "ProjectsPage"],
    ["settings", "SettingsPage"],
    ["requests", "RequestsPage"],
    ["developers", "DevelopersPage"],
  ];

  for (const [route, component] of routes) {
    const page = await read(`src/app/(workspace)/${route}/page.tsx`);
    assert.match(page, new RegExp(`<${component}\\s*/>`), `${route} should reuse its extracted component`);
  }

  const detail = await read("src/app/(workspace)/developers/[id]/page.tsx");
  assert.match(detail, /DeveloperDetailPage params=\{params\}/);
  assert.match(detail, /ClientDevelopersGate/);
  assert.match(await read("src/app/(workspace)/layout.tsx"), /WorkspaceRouteGate/);
});

test("legacy shared routes redirect to top-level routes and preserve query strings", async () => {
  const routeMap = [
    ["chat", "chat"],
    ["profile", "profile"],
    ["projects", "projects"],
    ["settings", "settings"],
    ["requests", "requests"],
    ["developers", "developers"],
  ];

  for (const [oldRoute, newRoute] of routeMap) {
    const page = await read(`src/app/dashboard/${oldRoute}/page.tsx`);
    assert.match(page, /redirect\(/, `${oldRoute} compatibility path should redirect`);
    assert.match(page, new RegExp(`"/${newRoute}"`));
    assert.match(page, /appendRouteSearchParams/);
  }

  const details = await read("src/app/dashboard/developers/[id]/page.tsx");
  assert.match(details, /redirect\(/);
  assert.match(details, /`\/developers\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(await read("src/lib/commerce/legacy-route.ts"), /query\.append\(key, item\)/);
});

test("timeline and kanban are shared top-level routes with safe legacy redirects", async () => {
  const timelineRoute = await read("src/app/(workspace)/timeline/page.tsx");
  const kanbanRoute = await read("src/app/(workspace)/kanban/[id]/page.tsx");
  const timeline = await read("src/components/workspace/TimelinePage.tsx");
  const kanban = await read("src/components/workspace/KanbanPage.tsx");
  const oldTimeline = await read("src/app/dashboard/timeline/page.tsx");
  const oldKanban = await read("src/app/dashboard/kanban/[id]/page.tsx");
  const navigation = await read("src/app/dashboard/layout.tsx");

  assert.match(timelineRoute, /<TimelinePage\s*\/>/);
  assert.match(kanbanRoute, /<KanbanPage params=\{params\}\s*\/>/);
  assert.match(timeline, /\.or\(`client_id\.eq\.\$\{session\.user\.id\},developer_id\.eq\.\$\{session\.user\.id\}`\)/);
  assert.match(timeline, /router\.push\(workspaceRole === "client" \? "\/marketplace" : "\/dashboard"\)/);
  assert.match(kanban, /\.eq\('id', projectId\)\.maybeSingle\(\)/);
  assert.match(kanban, /if \(!proj \|\| \(proj\.client_id !== authData\.user\.id && proj\.developer_id !== authData\.user\.id\)\)[\s\S]*?setAccessDenied\(true\)[\s\S]*?return;/);
  assert.match(kanban, /if \(!authorizedProjectId \|\| !WORK_ITEMS_READ_ENABLED\) return;/);
  assert.match(kanban, /if \(!authorizedProjectId\) return;\s*if \(!WORK_ITEMS_RLS_ENABLED\) return;/);
  assert.match(kanban, /loadProjectWorkItems\(supabase, \[authorizedProjectId\]\)/);
  assert.doesNotMatch(kanban, /\.from\(['"](?:tasks|timeline_steps)['"]\)/);
  assert.match(oldTimeline, /redirect\(appendRouteSearchParams\("\/timeline"/);
  assert.match(oldKanban, /`\/kanban\/\$\{encodeURIComponent\(id\)\}`/);
  assert.match(oldKanban, /appendRouteSearchParams/);
  assert.match(navigation, /label="Progresso Integrado"[\s\S]*?href="\/timeline"/);
  assert.doesNotMatch(navigation, /href="\/dashboard\/timeline"/);
});

test("role routing reads profiles and preserves the approved admin guard", async () => {
  const roleHelper = await read("src/lib/commerce/account-role.ts");
  const discoverWorkspace = await read("src/components/workspace/DiscoverWorkspace.tsx");
  const dashboardGate = await read("src/app/dashboard/DashboardRoleGate.tsx");
  const marketplaceGate = await read("src/app/marketplace/MarketplaceRoleGate.tsx");
  const workspaceGate = await read("src/components/workspace/WorkspaceRouteGate.tsx");
  const developerGate = await read("src/components/workspace/ClientDevelopersGate.tsx");
  const projectsPage = await read("src/components/workspace/ProjectsPage.tsx");

  assert.match(roleHelper, /from\("profiles"\)[\s\S]*?select\("role"\)/);
  assert.match(dashboardGate, /getProfileWorkspaceRole\(user\.id\)/);
  assert.match(marketplaceGate, /getProfileWorkspaceRole\(user\.id\)/);
  for (const source of [dashboardGate, marketplaceGate, workspaceGate, developerGate]) {
    assert.match(source, /isUserAdmin\(user\)/);
    assert.doesNotMatch(source, /user_metadata\?\.role/);
  }
  assert.match(workspaceGate, /router\.replace\("\/admin"\)/);
  assert.match(developerGate, /role === "developer" \? "\/dashboard" : "\/marketplace"/);
  assert.match(projectsPage, /getProfileWorkspaceRole\(session\.user\.id\)/);
  assert.match(projectsPage, /\.or\(`client_id\.eq\.\$\{session\.user\.id\},developer_id\.eq\.\$\{session\.user\.id\}`\)/);
  assert.match(await read("src/components/marketplace/MarketplacePage.tsx"), /DiscoverWorkspace mode="marketplace"/);
  assert.match(await read("src/components/dashboard/DeveloperDashboardPage.tsx"), /DiscoverWorkspace mode="developer-dashboard"/);
  assert.doesNotMatch(discoverWorkspace, /getAuthenticatedAccountType|user_metadata\?\.role/);
});

test("shared navigation points to top-level routes for clients and developers", async () => {
  const layout = await read("src/app/dashboard/layout.tsx");
  for (const href of ["/chat", "/profile", "/projects", "/settings", "/requests"]) {
    assert.ok(layout.includes(`href="${href}"`), `missing top-level nav link ${href}`);
  }
  assert.match(layout, /label="Marketplace"[^\n]*href="\/marketplace"/);
  assert.match(layout, /label="Dashboard"[^\n]*href="\/dashboard"/);

  const components = await Promise.all([
    "ChatPage.tsx",
    "ProfilePage.tsx",
    "ProjectsPage.tsx",
    "SettingsPage.tsx",
    "RequestsPage.tsx",
    "DevelopersPage.tsx",
    "DeveloperDetailPage.tsx",
    "DiscoverWorkspace.tsx",
  ].map((file) => read(`src/components/workspace/${file}`)));
  const sharedContent = components.join("\n");
  assert.doesNotMatch(sharedContent, /\/dashboard\/(chat|profile|projects|settings|requests|developers)/);
  assert.doesNotMatch(sharedContent, /user_metadata\?\.role/);
});
