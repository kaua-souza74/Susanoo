import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
globalThis.__currentUser = null;
globalThis.__dbMockState = {
  errors: {},
  profiles: [
    { id: "c1111111-1111-1111-1111-111111111111", role: "client", name: "Mock Client", email: "client@example.invalid" },
    { id: "d2222222-2222-2222-2222-222222222222", role: "developer", name: "Mock Developer", email: "developer@example.invalid" },
  ],
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:server-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:admin-supabase" };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) {
      const directPath = path.join(root, "src", specifier.slice(2));
      if (existsSync(directPath)) return nextResolve(pathToFileURL(directPath).href, context);
      const tsPath = path.join(root, "src", `${specifier.slice(2)}.ts`);
      if (existsSync(tsPath)) return nextResolve(pathToFileURL(tsPath).href, context);
      const tsxPath = path.join(root, "src", `${specifier.slice(2)}.tsx`);
      if (existsSync(tsxPath)) return nextResolve(pathToFileURL(tsxPath).href, context);
      return nextResolve(pathToFileURL(tsPath).href, context);
    }
    if (specifier.startsWith(".") && context.parentURL?.startsWith("file:")) {
      const candidate = new URL(`${specifier}.ts`, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) return nextResolve(candidate.href, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === "mock:server-only") return { format: "module", shortCircuit: true, source: "export {};" };
    if (url === "mock:admin-supabase") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export function createClient() {
            return {
              auth: {
                async getUser(token) {
                  if (token === "h.eyJhYWwiOiJhYWwyIn0.s") return { data: { user: globalThis.__currentUser }, error: null };
                  return { data: { user: null }, error: new Error("invalid token") };
                }
              },
              from(table) {
                return {
                  select(cols) {
                    const error = globalThis.__dbMockState.errors[table] ?? null;
                    return {
                      order() { return Promise.resolve({ data: table === "profiles" ? globalThis.__dbMockState.profiles : [{ id: "mock-1", name: "Mock" }], error }); },
                      in(column, ids) { return Promise.resolve({ data: globalThis.__dbMockState.profiles.filter((profile) => ids.includes(profile.id)), error }); },
                      eq() { return { order() { return Promise.resolve({ data: [], error }); } }; },
                      or() { return { order() { return Promise.resolve({ data: [], error: null }); } }; },
                      then(resolve, reject) { return Promise.resolve({ data: table === "p0c85_project_previews" ? null : [], error }).then(resolve, reject); }
                    };
                  },
                  insert(rows) {
                    return {
                      select() {
                        return {
                          single() { return Promise.resolve({ data: { id: "00000000-0000-0000-0000-000000000001", ...rows[0] }, error: globalThis.__dbMockState.errors[table] ?? null }); }
                        };
                      }
                    };
                  },
                  update(updates) {
                    return {
                      eq() {
                        return {
                          select() {
                            return {
                              single() { return Promise.resolve({ data: { id: "00000000-0000-0000-0000-000000000001", ...updates }, error: null }); }
                            };
                          }
                        };
                      }
                    };
                  },
                  delete() {
                    return {
                      eq() { return Promise.resolve({ error: null }); }
                    };
                  }
                };
              }
            };
          }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-pub-key";
process.env.SUPABASE_SECRET_KEY = "test-service-key";

const { NextRequest } = await import("next/server.js");
const { GET: getClients } = await import("../src/app/api/admin/clients/route.ts");
const { GET: getClientProjects } = await import("../src/app/api/admin/clients/[id]/projects/route.ts");
const { GET: getProjects, POST: postProject } = await import("../src/app/api/admin/projects/route.ts");
const { PATCH: patchProject, DELETE: deleteProject } = await import("../src/app/api/admin/projects/[id]/route.ts");
const { GET: getTeam } = await import("../src/app/api/admin/team/route.ts");

function createReq(url, method = "GET", token = "h.eyJhYWwiOiJhYWwyIn0.s", body = null) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers["authorization"] = `Bearer ${token}`;
  const init = { method, headers };
  if (body) init.body = JSON.stringify(body);
  return new NextRequest(url, init);
}

const ADMIN_USER = {
  id: "f981bed8-1965-478b-84d1-c7de041731dc",
  app_metadata: { is_admin: true },
};

const CLIENT_USER = {
  id: "c1111111-1111-1111-1111-111111111111",
  user_metadata: { role: "client" },
};

const DEVELOPER_USER = {
  id: "d2222222-2222-2222-2222-222222222222",
  user_metadata: { role: "developer" },
};

// 1. ANON / MISSING TOKEN => 403
test("GET /api/admin/clients without token denied with 403", async () => {
  const req = createReq("http://localhost:3000/api/admin/clients", "GET", null);
  const res = await getClients(req);
  assert.equal(res.status, 403);
});

// 2. CLIENT AUTHENTICATED => 403
test("GET /api/admin/clients as client user denied with 403", async () => {
  globalThis.__currentUser = CLIENT_USER;
  const req = createReq("http://localhost:3000/api/admin/clients");
  const res = await getClients(req);
  assert.equal(res.status, 403);
});

// 3. DEVELOPER AUTHENTICATED => 403
test("GET /api/admin/projects as developer user denied with 403", async () => {
  globalThis.__currentUser = DEVELOPER_USER;
  const req = createReq("http://localhost:3000/api/admin/projects");
  const res = await getProjects(req);
  assert.equal(res.status, 403);
});

// 4. INVALID TOKEN => 403
test("GET /api/admin/team with invalid token denied with 403", async () => {
  globalThis.__currentUser = null;
  const req = createReq("http://localhost:3000/api/admin/team", "GET", "invalid-token");
  const res = await getTeam(req);
  assert.equal(res.status, 403);
});

// 5. ADMIN => ALLOWED
test("GET /api/admin/clients as admin allowed (200)", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const req = createReq("http://localhost:3000/api/admin/clients");
  const res = await getClients(req);
  assert.equal(res.status, 200);
});

test("GET /api/admin/projects as admin allowed (200)", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = {};
  const req = createReq("http://localhost:3000/api/admin/projects");
  const res = await getProjects(req);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.projects[0].task_progress, { totalTasks: 0, completedTasks: 0, progressPercent: 0, hasTasks: false });
});

test("GET /api/admin/projects tolerates only an absent optional preview table", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = {
    p0c85_project_previews: { code: "PGRST205", message: "Could not find the table public.p0c85_project_previews in the schema cache" },
  };
  const req = createReq("http://localhost:3000/api/admin/projects");
  const res = await getProjects(req);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(Array.isArray(body.projects));
  assert.equal(body.projects[0].preview_url, null);
  globalThis.__dbMockState.errors = {};
});

test("GET /api/admin/projects still fails for preview errors other than missing optional relation", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = { p0c85_project_previews: { code: "42501", message: "permission denied" } };
  const req = createReq("http://localhost:3000/api/admin/projects");
  const res = await getProjects(req);
  assert.equal(res.status, 500);
  globalThis.__dbMockState.errors = {};
});

// 6. INPUT VALIDATION: INVALID UUID
test("GET /api/admin/clients/[id]/projects with invalid UUID returns 400", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const req = createReq("http://localhost:3000/api/admin/clients/invalid-uuid/projects");
  const res = await getClientProjects(req, { params: Promise.resolve({ id: "invalid-uuid" }) });
  assert.equal(res.status, 400);
});

test("DELETE /api/admin/projects/[id] with invalid UUID returns 400", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const req = createReq("http://localhost:3000/api/admin/projects/not-a-uuid", "DELETE");
  const res = await deleteProject(req, { params: Promise.resolve({ id: "not-a-uuid" }) });
  assert.equal(res.status, 400);
});

// 7. INPUT VALIDATION: POST WITH EXTRA / UNALLOWED FIELDS
test("POST /api/admin/projects with unallowed field rejected with 400", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const req = createReq("http://localhost:3000/api/admin/projects", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    name: "Projeto Teste",
    client_id: "c1111111-1111-1111-1111-111111111111",
    malicious_extra_field: "inject"
  });
  const res = await postProject(req);
  assert.equal(res.status, 400);
});

// 8. INPUT VALIDATION: PATCH EMPTY BODY OR UNALLOWED FIELD
test("PATCH /api/admin/projects/[id] with empty body rejected with 400", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const validId = "00000000-0000-0000-0000-000000000001";
  const req = createReq(`http://localhost:3000/api/admin/projects/${validId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", {});
  const res = await patchProject(req, { params: Promise.resolve({ id: validId }) });
  assert.equal(res.status, 400);
});

test("PATCH /api/admin/projects/[id] with unallowed field rejected with 400", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const validId = "00000000-0000-0000-0000-000000000001";
  const req = createReq(`http://localhost:3000/api/admin/projects/${validId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", {
    client_id: "c1111111-1111-1111-1111-111111111111" // client_id não é permitido em PATCH de projeto
  });
  const res = await patchProject(req, { params: Promise.resolve({ id: validId }) });
  assert.equal(res.status, 400);
});

test("PATCH /api/admin/projects/[id] cannot manually override task-derived progress", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const validId = "00000000-0000-0000-0000-000000000001";
  const req = createReq(`http://localhost:3000/api/admin/projects/${validId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", {
    manual_progress: 75
  });
  const res = await patchProject(req, { params: Promise.resolve({ id: validId }) });
  assert.equal(res.status, 400);
});

// 9. VALID OPERATIONS ALLOWED
test("POST /api/admin/projects with valid fields succeeds with 201", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = {};
  const req = createReq("http://localhost:3000/api/admin/projects", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    name: "Projeto Válido",
    client_id: "c1111111-1111-1111-1111-111111111111",
    deploy_url: "exemplo.com.br",
    show_in_gallery: false
  });
  const res = await postProject(req);
  assert.equal(res.status, 201);
});

test("POST /api/admin/projects rejects a developer id whose profile role is not developer", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = {};
  const req = createReq("http://localhost:3000/api/admin/projects", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    name: "Projeto com desenvolvedor inválido",
    client_id: "c1111111-1111-1111-1111-111111111111",
    developer_id: "c1111111-1111-1111-1111-111111111111",
  });
  const res = await postProject(req);
  assert.equal(res.status, 400);
});

test("POST /api/admin/projects refuses gallery publication during creation", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const req = createReq("http://localhost:3000/api/admin/projects", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    name: "Projeto não deve ser publicado ao criar",
    client_id: "c1111111-1111-1111-1111-111111111111",
    show_in_gallery: true,
  });
  const res = await postProject(req);
  assert.equal(res.status, 400);
});

test("POST /api/admin/projects returns 500 on persistence failure without reporting success", async () => {
  globalThis.__currentUser = ADMIN_USER;
  globalThis.__dbMockState.errors = { projects: { code: "XX000", message: "mock database failure" } };
  const req = createReq("http://localhost:3000/api/admin/projects", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    name: "Projeto cujo INSERT falha",
    client_id: "c1111111-1111-1111-1111-111111111111",
  });
  const res = await postProject(req);
  assert.equal(res.status, 500);
  globalThis.__dbMockState.errors = {};
});

test("PATCH /api/admin/projects/[id] with allowed fields succeeds with 200", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const validId = "00000000-0000-0000-0000-000000000001";
  const req = createReq(`http://localhost:3000/api/admin/projects/${validId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", {
    status: "concluido"
  });
  const res = await patchProject(req, { params: Promise.resolve({ id: validId }) });
  assert.equal(res.status, 200);
});

test("DELETE /api/admin/projects/[id] with valid UUID succeeds with 200", async () => {
  globalThis.__currentUser = ADMIN_USER;
  const validId = "00000000-0000-0000-0000-000000000001";
  const req = createReq(`http://localhost:3000/api/admin/projects/${validId}`, "DELETE");
  const res = await deleteProject(req, { params: Promise.resolve({ id: validId }) });
  assert.equal(res.status, 200);
});
