import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync } from "node:fs";
import path from "node:path";
import test, { beforeEach } from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const notificationId = "30000000-0000-4000-8000-000000000001";
const expectedColumns = ["id", "title", "content", "type", "read", "user_id", "created_at"];
globalThis.__notificationTestUser = null;
globalThis.__notificationServiceClientCreations = 0;
globalThis.__notificationRows = [];
globalThis.__notificationNextId = 2;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { shortCircuit: true, url: "mock:server-only" };
    if (specifier === "@supabase/supabase-js") return { shortCircuit: true, url: "mock:notifications-supabase" };
    if (specifier === "next/server") return nextResolve("next/server.js", context);
    if (specifier.startsWith("@/")) {
      const tsPath = path.join(root, "src", `${specifier.slice(2)}.ts`);
      if (existsSync(tsPath)) return nextResolve(pathToFileURL(tsPath).href, context);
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
    if (url === "mock:notifications-supabase") {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          const columns = ${JSON.stringify(expectedColumns)};
          function project(row, selection) {
            const requested = (selection || columns.join(",")).split(",").map(value => value.trim());
            return Object.fromEntries(requested.filter(key => columns.includes(key)).map(key => [key, row[key]]));
          }
          function createServiceClient() {
            return {
              from(table) {
                if (table !== "notifications") throw new Error("Unexpected table: " + table);
                let operation = "select";
                let selected = columns.join(",");
                let values = null;
                let rowId = null;
                let affected = null;
                const query = {
                  select(selection) { selected = selection; return query; },
                  order() { return Promise.resolve({ data: globalThis.__notificationRows.map(row => project(row, selected)), error: null }); },
                  insert(rows) {
                    operation = "insert";
                    values = rows[0];
                    const id = "30000000-0000-4000-8000-" + String(globalThis.__notificationNextId++).padStart(12, "0");
                    affected = { id, ...values, created_at: "2026-10-06T00:00:00.000Z", internal_secret: "never-return" };
                    globalThis.__notificationRows.push(affected);
                    return query;
                  },
                  update(updates) { operation = "update"; values = updates; return query; },
                  delete() { operation = "delete"; return query; },
                  eq(field, value) {
                    if (field !== "id") throw new Error("Unexpected filter field: " + field);
                    rowId = value;
                    const index = globalThis.__notificationRows.findIndex(row => row.id === value);
                    affected = index < 0 ? null : globalThis.__notificationRows[index];
                    if (operation === "update" && affected) Object.assign(affected, values);
                    if (operation === "delete" && index >= 0) globalThis.__notificationRows.splice(index, 1);
                    return query;
                  },
                  async single() { return { data: affected ? project(affected, selected) : null, error: affected ? null : new Error("not found") }; },
                  async maybeSingle() { return { data: affected ? project(affected, selected) : null, error: null }; },
                };
                return query;
              },
            };
          }
          export function createClient(_url, key) {
            if (key === "test-service-key") {
              globalThis.__notificationServiceClientCreations++;
              return createServiceClient();
            }
            return { auth: { async getUser(token) {
              const users = {
                "h.eyJhYWwiOiJhYWwyIn0.s": { id: "f981bed8-1965-478b-84d1-c7de041731dc", app_metadata: { is_admin: true } },
                "client-token": { id: "c1111111-1111-1111-1111-111111111111", user_metadata: { role: "client" } },
                "developer-token": { id: "d2222222-2222-2222-2222-222222222222", user_metadata: { role: "developer" } },
              };
              const user = users[token];
              return user ? { data: { user }, error: null } : { data: { user: null }, error: new Error("invalid token") };
            } } };
          }
        `,
      };
    }
    return nextLoad(url, context);
  },
});

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key";
process.env.SUPABASE_SECRET_KEY = "test-service-key";

const { NextRequest } = await import("next/server.js");
const { GET, POST } = await import("../src/app/api/admin/notifications/route.ts");
const { PATCH, DELETE } = await import("../src/app/api/admin/notifications/[id]/route.ts");

function request(url, method = "GET", token = "h.eyJhYWwiOiJhYWwyIn0.s", body) {
  const headers = { "Content-Type": "application/json", origin: new URL(url).origin };
  if (token) headers.authorization = `Bearer ${token}`;
  return new NextRequest(url, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

function context(id) {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  globalThis.__notificationRows = [{
    id: notificationId,
    title: "Seed notice",
    content: "Fixture",
    type: "info",
    read: false,
    user_id: null,
    created_at: "2026-10-05T00:00:00.000Z",
    internal_secret: "never-return",
  }];
  globalThis.__notificationNextId = 2;
  globalThis.__notificationServiceClientCreations = 0;
});

test("unauthenticated, client, and developer requests are denied before service client creation", async () => {
  for (const token of [null, "client-token", "developer-token"]) {
    const response = await GET(request("http://localhost:3000/api/admin/notifications", "GET", token));
    assert.equal(response.status, 403);

    const postResponse = await POST(request("http://localhost:3000/api/admin/notifications", "POST", token, {
      title: "Unauthorized",
      content: "Must not reach service role",
    }));
    assert.equal(postResponse.status, 403);

    const patchResponse = await PATCH(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "PATCH", token, { read: true }), context(notificationId));
    assert.equal(patchResponse.status, 403);

    const deleteResponse = await DELETE(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "DELETE", token), context(notificationId));
    assert.equal(deleteResponse.status, 403);
  }
  assert.equal(globalThis.__notificationServiceClientCreations, 0);
});

test("admin GET returns allowlisted notification fields only", async () => {
  const response = await GET(request("http://localhost:3000/api/admin/notifications"));
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.notifications.length, 1);
  assert.deepEqual(Object.keys(payload.notifications[0]).sort(), [...expectedColumns].sort());
  assert.equal(JSON.stringify(payload).includes("internal_secret"), false);
});

test("admin POST creates a broadcast with server-owned values", async () => {
  const response = await POST(request("http://localhost:3000/api/admin/notifications", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    title: "Deploy concluído",
    content: "O deploy foi concluído.",
    type: "success",
  }));
  const payload = await response.json();
  assert.equal(response.status, 201);
  assert.equal(payload.notification.user_id, null);
  assert.equal(payload.notification.read, false);
  assert.equal(JSON.stringify(payload).includes("internal_secret"), false);
});

test("admin POST rejects mass-assignment and unknown fields", async () => {
  for (const extra of [{ user_id: "c1111111-1111-1111-1111-111111111111" }, { id: notificationId }, { created_at: "now" }, { read: true }]) {
    const response = await POST(request("http://localhost:3000/api/admin/notifications", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
      title: "Blocked",
      content: "No mass assignment",
      ...extra,
    }));
    assert.equal(response.status, 400);
  }
});

test("admin PATCH only permits read=true and rejects mass assignment", async () => {
  const ok = await PATCH(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { read: true }), context(notificationId));
  assert.equal(ok.status, 200);
  assert.equal(globalThis.__notificationRows[0].read, true);

  const massAssignment = await PATCH(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { read: true, user_id: null }), context(notificationId));
  assert.equal(massAssignment.status, 400);
  const unsupportedValue = await PATCH(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { read: false }), context(notificationId));
  assert.equal(unsupportedValue.status, 400);
});

test("admin DELETE removes a notification", async () => {
  const response = await DELETE(request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "DELETE"), context(notificationId));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.equal(globalThis.__notificationRows.length, 0);
});

test("mutation routes reject cross-origin admin requests before service client creation", async () => {
  const postReq = request("http://localhost:3000/api/admin/notifications", "POST", "h.eyJhYWwiOiJhYWwyIn0.s", {
    title: "Blocked origin",
    content: "Must not execute",
  });
  postReq.headers.set("origin", "https://attacker.invalid");
  const patchReq = request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { read: true });
  patchReq.headers.set("origin", "https://attacker.invalid");
  const deleteReq = request(`http://localhost:3000/api/admin/notifications/${notificationId}`, "DELETE");
  deleteReq.headers.set("origin", "https://attacker.invalid");

  assert.equal((await POST(postReq)).status, 403);
  assert.equal((await PATCH(patchReq, context(notificationId))).status, 403);
  assert.equal((await DELETE(deleteReq, context(notificationId))).status, 403);
  assert.equal(globalThis.__notificationServiceClientCreations, 0);
});

test("invalid UUID is rejected on PATCH and DELETE", async () => {
  const patch = await PATCH(request("http://localhost:3000/api/admin/notifications/nope", "PATCH", "h.eyJhYWwiOiJhYWwyIn0.s", { read: true }), context("nope"));
  const remove = await DELETE(request("http://localhost:3000/api/admin/notifications/nope", "DELETE"), context("nope"));
  assert.equal(patch.status, 400);
  assert.equal(remove.status, 400);
});
