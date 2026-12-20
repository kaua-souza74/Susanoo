import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const adminId = "f981bed8-1965-478b-84d1-c7de041731dc";
const projectId = "11111111-1111-4111-8111-111111111111";
globalThis.__workItems = { currentUser: null, tables: { projects: [{ id: projectId, name: "Projeto de teste" }], tasks: [], timeline_steps: [] } };

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:server-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:work-items-supabase" };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) {
      const base = path.join(root, "src", specifier.slice(2));
      if (existsSync(base)) return nextResolve(pathToFileURL(base).href, context);
      for (const extension of [".ts", ".tsx", ".mjs"]) {
        if (existsSync(`${base}${extension}`)) return nextResolve(pathToFileURL(`${base}${extension}`).href, context);
      }
      return nextResolve(pathToFileURL(`${base}.ts`).href, context);
    }
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const base = fileURLToPath(new URL(specifier, context.parentURL));
      for (const extension of [".ts", ".mjs"]) {
        if (existsSync(`${base}${extension}`)) return nextResolve(pathToFileURL(`${base}${extension}`).href, context);
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:server-only") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:work-items-supabase") {
      return { format: "module", shortCircuit: true, source: `
        class Query {
          constructor(table) { this.table = table; this.filters = []; this.mode = "read"; this.values = null; }
          select() { return this; }
          eq(column, value) { this.filters.push([column, value]); return this; }
          order() { return this; }
          matches(row) { return this.filters.every(([column, value]) => row[column] === value); }
          result() {
            const rows = globalThis.__workItems.tables[this.table];
            if (this.mode === "insert") {
              const row = { id: this.table === "tasks" ? "33333333-3333-4333-8333-333333333333" : "44444444-4444-4444-8444-444444444444", ...this.values };
              rows.push(row); return { data: row, error: null };
            }
            if (this.mode === "update") {
              const found = rows.filter(row => this.matches(row));
              found.forEach(row => Object.assign(row, this.values));
              return { data: found[0] ?? null, error: null };
            }
            if (this.mode === "delete") {
              const found = rows.filter(row => this.matches(row));
              globalThis.__workItems.tables[this.table] = rows.filter(row => !this.matches(row));
              return { data: found, error: null };
            }
            return { data: rows.filter(row => this.matches(row)), error: null };
          }
          maybeSingle() { return Promise.resolve(this.result()).then(({ data, error }) => ({ data: data?.[0] ?? null, error })); }
          single() { return Promise.resolve(this.result()); }
          insert(values) { this.mode = "insert"; this.values = Array.isArray(values) ? values[0] : values; return this; }
          update(values) { this.mode = "update"; this.values = values; return this; }
          delete() { this.mode = "delete"; return this; }
          then(resolve, reject) { return Promise.resolve(this.result()).then(resolve, reject); }
        }
        export function createClient(_url, key) {
          if (key === "public-test-key") return { auth: { async getUser(token) {
            if (token === "h.eyJhYWwiOiJhYWwyIn0.s") return { data: { user: { id: ${JSON.stringify(adminId)}, app_metadata: { is_admin: true } } }, error: null };
            if (token === "client-token") return { data: { user: { id: "55555555-5555-4555-8555-555555555555", user_metadata: { is_admin: true, role: "admin" } } }, error: null };
            return { data: { user: null }, error: new Error("invalid") };
          } } };
          return { from(table) { return new Query(table); } };
        }
      ` };
    }
    return nextLoad(url, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "public-test-key";
process.env.SUPABASE_SECRET_KEY = "service-test-key";
delete process.env.NEXT_PUBLIC_WORK_ITEMS_RLS_ENABLED;

const progress = await import("../src/lib/work-items/progress.mjs");
const validation = await import("../src/lib/work-items/admin-validation.mjs");
const { NextRequest } = await import("next/server.js");
const { GET, POST, PATCH, DELETE } = await import("../src/app/api/admin/work-items/route.ts");

function resetDb() {
  globalThis.__workItems.tables = {
    projects: [{ id: projectId, name: "Projeto de teste" }],
    tasks: [],
    timeline_steps: [],
  };
}

function request(url, method = "GET", token = "h.eyJhYWwiOiJhYWwyIn0.s", body) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest(`http://localhost${url}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

test("task progress uses distinct task ids, done status and one rounding rule", () => {
  assert.deepEqual(progress.calculateTaskProgress([]), { totalTasks: 0, completedTasks: 0, progressPercent: 0, hasTasks: false });
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "doing" }, { id: "c", status: "todo" }, { id: "d", status: "review" }]).progressPercent, 25);
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "done" }, { id: "c", status: "todo" }, { id: "d", status: "review" }]).progressPercent, 50);
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "done" }, { id: "c", status: "done" }, { id: "d", status: "review" }]).progressPercent, 75);
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "done" }, { id: "c", status: "done" }, { id: "d", status: "done" }]).progressPercent, 100);
  assert.deepEqual(progress.calculateTaskProgress([{ id: "same", status: "done" }, { id: "same", status: "todo" }, { id: "odd", status: "unknown" }]), { totalTasks: 2, completedTasks: 1, progressPercent: 50, hasTasks: true });
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "todo" }]).progressPercent, 50, "reopening a task reduces progress");
  assert.equal(progress.calculateTaskProgress([{ id: "a", status: "done" }, { id: "b", status: "todo" }].slice(0, 1)).progressPercent, 100, "deleting an incomplete task changes the denominator");
});

test("task progress reads the authenticated membership API, preserves failures and groups by project", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const queryClient = { auth: { getSession: async () => ({ data: { session: { access_token: "synthetic-token" } }, error: null }) } };
  globalThis.fetch = async (url, init) => {
    const target = new URL(url, "http://localhost:3000");
    assert.equal(target.pathname, "/api/work-items");
    assert.equal(init.headers.Authorization, "Bearer synthetic-token");
    assert.deepEqual(target.searchParams.get("projectIds").split(","), [projectId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]);
    return Response.json({ tasks: [
              { id: "t1", project_id: projectId, status: "done" },
              { id: "t2", project_id: projectId, status: "todo" },
              { id: "t3", project_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", status: "todo" },
            ], timeline_steps: [] });
  };
  const byProject = await progress.loadTaskProgress(queryClient, [projectId, projectId, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"]);
  assert.equal(byProject.get(projectId).progressPercent, 50);
  assert.deepEqual(byProject.get("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"), { totalTasks: 1, completedTasks: 0, progressPercent: 0, hasTasks: true });
  globalThis.fetch = async () => Response.json({ error: "denied" }, { status: 403 });
  await assert.rejects(progress.loadTaskProgress(queryClient, [projectId]), /Não foi possível carregar/);
  assert.equal(progress.WORK_ITEMS_RLS_ENABLED, false, "direct database Realtime remains closed pending RLS verification");
  assert.equal(progress.WORK_ITEMS_READ_ENABLED, true, "membership API remains available for authorized reads");
});

test("task status and timeline payload validators reject forged fields and invalid statuses", () => {
  assert.equal(validation.validateTaskCreate({ title: "Item", project_id: projectId, assignee: "Time" }), null);
  assert.match(validation.validateTaskCreate({ title: "Item", developer_id: projectId }), /Campo não permitido/);
  assert.equal(validation.validateTaskPatch({ status: "done" }), null);
  assert.match(validation.validateTaskPatch({ status: "completed" }), /Status/);
  assert.equal(validation.validateTimelineCreate({ project_id: projectId, title: "Marco", status: "upcoming" }), null);
  assert.match(validation.validateTimelinePatch({ project_id: projectId }), /Campos/);
});

test("admin work-item API denies missing and user-declared admin authority", async () => {
  const anonymous = await GET(request("/api/admin/work-items?kind=tasks", "GET", null));
  assert.equal(anonymous.status, 403);
  const client = await GET(request("/api/admin/work-items?kind=tasks", "GET", "client-token"));
  assert.equal(client.status, 403);
});

test("admin task and timeline operations validate project membership and payload", async () => {
  resetDb();
  const noProject = await POST(request("/api/admin/work-items", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "tasks", title: "Orphan", project_id: "99999999-9999-4999-8999-999999999999" }));
  assert.equal(noProject.status, 404);
  assert.equal(globalThis.__workItems.tables.tasks.length, 0);

  const createdTask = await POST(request("/api/admin/work-items", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "tasks", title: "Entrega", project_id: projectId }));
  assert.equal(createdTask.status, 201);
  const createdTaskBody = await createdTask.json();
  assert.equal(createdTaskBody.item.status, "todo");
  assert.equal(createdTaskBody.item.project_id, projectId);

  const invalidStatus = await PATCH(request("/api/admin/work-items", "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "tasks", id: createdTaskBody.item.id, changes: { status: "approved" } }));
  assert.equal(invalidStatus.status, 400);
  assert.equal(globalThis.__workItems.tables.tasks[0].status, "todo");

  const updated = await PATCH(request("/api/admin/work-items", "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "tasks", id: createdTaskBody.item.id, changes: { status: "done" } }));
  assert.equal(updated.status, 200);
  assert.equal((await updated.json()).item.status, "done");

  const timeline = await POST(request("/api/admin/work-items", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "timeline_steps", project_id: projectId, title: "Planejamento", status: "upcoming" }));
  assert.equal(timeline.status, 201);
  const timelineBody = await timeline.json();
  const forbiddenMove = await PATCH(request("/api/admin/work-items", "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { kind: "timeline_steps", id: timelineBody.item.id, changes: { project_id: "99999999-9999-4999-8999-999999999999" } }));
  assert.equal(forbiddenMove.status, 400);

  const missing = await DELETE(request("/api/admin/work-items?kind=timeline_steps&id=99999999-9999-4999-8999-999999999999", "DELETE", "h.eyJhYWwiOiJhYWwyIn0.s"));
  assert.equal(missing.status, 404);
});

test("project progress screens use task progress and admin pages route work-item DML through the server", async () => {
  const [tasksPage, timelinePage, api, adminServer, adminAuth, projectsPage, kanbanPage, timelineWorkspace, deployPage, clientsPage, profilePage, projectsApi] = await Promise.all([
    readFile(path.join(root, "src/app/admin/tasks/page.tsx"), "utf8"),
    readFile(path.join(root, "src/app/admin/timeline/page.tsx"), "utf8"),
    readFile(path.join(root, "src/app/api/admin/work-items/route.ts"), "utf8"),
    readFile(path.join(root, "src/lib/admin/server.ts"), "utf8"),
    readFile(path.join(root, "src/lib/admin/auth.ts"), "utf8"),
    readFile(path.join(root, "src/components/workspace/ProjectsPage.tsx"), "utf8"),
    readFile(path.join(root, "src/components/workspace/KanbanPage.tsx"), "utf8"),
    readFile(path.join(root, "src/components/workspace/TimelinePage.tsx"), "utf8"),
    readFile(path.join(root, "src/app/admin/deploy/page.tsx"), "utf8"),
    readFile(path.join(root, "src/app/admin/clients/page.tsx"), "utf8"),
    readFile(path.join(root, "src/components/workspace/ProfilePage.tsx"), "utf8"),
    readFile(path.join(root, "src/app/api/admin/projects/route.ts"), "utf8"),
  ]);
  assert.doesNotMatch(tasksPage, /supabase\.from\(['"]tasks['"]\)/);
  assert.doesNotMatch(timelinePage, /supabase\.from\(['"]timeline_steps['"]\)/);
  assert.match(tasksPage, /\/api\/admin\/work-items/);
  assert.match(timelinePage, /\/api\/admin\/work-items/);
  assert.doesNotMatch(`${tasksPage}\n${timelinePage}`, /\/api\/admin\/(?:tasks|timeline-steps)(?:\/|\?|['"`])/);
  for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
    assert.match(api, new RegExp(`export async function ${method}\\(`), `${method} must be handled by the current work-items endpoint`);
  }
  assert.match(api, /authorizeAdminRequest\(request\)/);
  assert.match(api, /getAdminServiceClient\(\)/);
  assert.ok(api.indexOf("authorizeAdminRequest(request)") < api.indexOf("getAdminServiceClient()"), "admin authorization must precede service-role client creation");
  assert.match(adminServer, /getAuthenticatedAdminUserId\(token\)/);
  assert.match(adminAuth, /client\.auth\.getUser\(token\)/);
  assert.doesNotMatch(`${tasksPage}\n${timelinePage}`, /SUPABASE_(?:SERVICE_ROLE_KEY|SECRET_KEY)/);
  for (const page of [projectsPage, kanbanPage, timelineWorkspace, deployPage, clientsPage, profilePage]) {
    assert.match(page, /progress\.mjs|task_progress/);
    assert.doesNotMatch(page, /manual_progress/);
  }
  assert.match(projectsApi, /calculateTaskProgressByProject/);
  assert.match(projectsApi, /task_progress/);
});
