import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import http from "node:http";
import { createClient } from "@supabase/supabase-js";
import { LAB_API_ORIGIN, NEXT_ORIGIN } from "./next-local-network-guard.mjs";
import { assertDisposableWorkItemsFixtureId } from "./work-items-lab-fixture-preflight.mjs";

const apiUrl = process.env.LOCAL_SUPABASE_URL;
const anonKey = process.env.LOCAL_SUPABASE_ANON_KEY;
const serviceKey = process.env.LOCAL_SUPABASE_SERVICE_KEY;
if (apiUrl !== LAB_API_ORIGIN || !anonKey || !serviceKey) throw new Error("Local-only HTTP test configuration is incomplete");

const service = createClient(apiUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = createClient(apiUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const appAuth = createClient(apiUrl, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const suffix = randomUUID();
const password = `Local-${randomUUID()}-Aa9!`;
const adminEmail = `admin-${suffix}@example.invalid`;
const clientEmail = `client-${suffix}@example.invalid`;
const ids = { admin: null, client: null, project: null, task: null, timeline: null };
const results = [];

function check(condition, label) {
  assert.ok(condition, label);
  results.push(label);
}

async function api(path, { method = "GET", token, cookie, body, origin } = {}) {
  const headers = { accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (origin) headers.origin = origin;
  const response = await fetch(`${NEXT_ORIGIN}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
    cache: "no-store",
  });
  let json = null;
  try { json = await response.json(); } catch { /* Keep status assertions independent of the response body. */ }
  return { response, json };
}

async function browserProxyApi(path, { method = "GET", token, cookie, body, origin } = {}) {
  const target = new URL(path, "http://localhost:3001");
  const headers = { host: target.host, accept: "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  if (cookie) headers.cookie = cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (origin) headers.origin = origin;
  const text = body === undefined ? undefined : JSON.stringify(body);
  const result = await new Promise((resolve, reject) => {
    const request = http.request({ hostname: "127.0.0.1", port: 3002, method, path: target.href, headers }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.once("end", () => {
        const raw = Buffer.concat(chunks).toString("utf8");
        const responseHeaders = response.headers;
        resolve({
          status: response.statusCode,
          headers: { get(name) { const value = responseHeaders[name.toLowerCase()]; return Array.isArray(value) ? value.join(", ") : value ?? null; } },
          async json() { return JSON.parse(raw); },
        });
      });
    });
    request.once("error", reject);
    request.end(text);
  });
  let json = null;
  try { json = await result.json(); } catch { /* Keep status assertions independent of non-JSON responses. */ }
  return { response: { status: result.status, headers: result.headers }, json };
}

async function createSyntheticUser(email, userMetadata) {
  const { data, error } = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: userMetadata,
  });
  if (error || !data.user) throw new Error("Local synthetic Auth user creation failed");
  assertDisposableWorkItemsFixtureId(data.user.id);
  return data.user;
}

async function promoteSyntheticAdmin(id) {
  const { data, error } = await service.auth.admin.updateUserById(id, { app_metadata: { is_admin: true } });
  if (error || data.user?.app_metadata?.is_admin !== true) throw new Error("Trusted local Auth admin promotion failed");
}

async function signIn(email) {
  const { data, error } = await anon.auth.signInWithPassword({ email, password });
  if (error || !data.session?.access_token) throw new Error("Local synthetic Auth sign-in failed");
  return data.session.access_token;
}

async function assertNoRows(table, column, id) {
  const { data, error } = await service.from(table).select("id").eq(column, id);
  if (error || data?.length) throw new Error(`Local cleanup check failed for ${table}`);
}

async function assertNoProfile(id) {
  const { data, error } = await service.from("profiles").select("id").eq("id", id);
  if (error || data?.length) throw new Error("Local Auth/profile cleanup check failed");
}

async function main() {
  let adminToken;
  let clientToken;
  try {
    const admin = await createSyntheticUser(adminEmail, { full_name: "Synthetic local work-items admin" });
    ids.admin = admin.id;
    await promoteSyntheticAdmin(admin.id);
    const client = await createSyntheticUser(clientEmail, { full_name: "Synthetic local client", role: "admin", is_admin: true });
    ids.client = client.id;
    const { data: clientProfile, error: profileError } = await service.from("profiles").select("id,role").eq("id", client.id).single();
    if (profileError || clientProfile?.role !== "client") throw new Error("User-controlled metadata did not resolve to the default client profile");
    adminToken = await signIn(adminEmail);
    clientToken = await signIn(clientEmail);
    const { data: trustedIdentity, error: identityError } = await anon.auth.getUser(adminToken);
    if (identityError || trustedIdentity.user?.app_metadata?.is_admin !== true) throw new Error("Fresh local admin session lacks trusted app_metadata authorization");
    console.log("PASS: local Auth returns trusted app_metadata on the refreshed synthetic admin session");
    const { data: appIdentity, error: appIdentityError } = await appAuth.auth.getUser(adminToken);
    if (appIdentityError || appIdentity.user?.app_metadata?.is_admin !== true) throw new Error("Application publishable key cannot validate trusted local admin session");
    console.log("PASS: application publishable key validates the synthetic admin session through local Auth");

    const anonymous = await api("/api/admin/work-items?kind=tasks");
    check(anonymous.response.status === 403, "anonymous request denied");
    const invalidToken = await api("/api/admin/work-items?kind=tasks", { token: "invalid.synthetic.token" });
    check(invalidToken.response.status === 403, "invalid token denied");
    const spoofedClient = await api("/api/admin/work-items?kind=tasks", { token: clientToken });
    check(spoofedClient.response.status === 403, "user_metadata admin spoof denied");

    const sessionOrigin = "http://localhost:3001";
    const session = await browserProxyApi("/api/admin/session", { method: "POST", token: adminToken, origin: sessionOrigin });
    const setCookie = session.response.headers.get("set-cookie") || "";
    const sessionCookie = setCookie.split(";")[0];
    check(session.response.status === 200 && sessionCookie.startsWith("susanoo-admin-session="), `trusted app_metadata admin session cookie issued for ${sessionOrigin}`);
    const cookieAccess = await browserProxyApi("/api/admin/work-items?kind=tasks", { cookie: sessionCookie });
    check(cookieAccess.response.status === 200 && Array.isArray(cookieAccess.json?.items), "admin cookie authorizes local work-items API");
    const adminTasksPage = await new Promise((resolve, reject) => {
      const request = http.request({ hostname: "127.0.0.1", port: 3002, method: "GET", path: "http://localhost:3001/admin/tasks", headers: { host: "localhost:3001", cookie: sessionCookie } }, (response) => { response.resume(); response.once("end", () => resolve(response)); });
      request.once("error", reject); request.end();
    });
    check(adminTasksPage.status === 200, "authenticated browser route /admin/tasks renders");
    const adminTimelinePage = await new Promise((resolve, reject) => {
      const request = http.request({ hostname: "127.0.0.1", port: 3002, method: "GET", path: "http://localhost:3001/admin/timeline", headers: { host: "localhost:3001", cookie: sessionCookie } }, (response) => { response.resume(); response.once("end", () => resolve(response)); });
      request.once("error", reject); request.end();
    });
    check(adminTimelinePage.status === 200, "authenticated browser route /admin/timeline renders");

    const { data: project, error: projectError } = await service.from("projects").insert({
      name: "Synthetic Lote 3.4A HTTP project",
      client_id: ids.client,
      status: "em_desenvolvimento",
      show_in_gallery: false,
    }).select("id").single();
    if (projectError || !project?.id) throw new Error("Local synthetic project creation failed");
    ids.project = project.id;

    const invalidKind = await api("/api/admin/work-items?kind=unexpected", { token: adminToken });
    check(invalidKind.response.status === 400, "invalid work-item kind rejected");
    const invalidProject = await api("/api/admin/work-items?kind=timeline_steps&projectId=bad", { token: adminToken });
    check(invalidProject.response.status === 400, "invalid project UUID rejected");
    const missingProject = await api("/api/admin/work-items?kind=timeline_steps&projectId=00000000-0000-4000-8000-000000000000", { token: adminToken });
    check(missingProject.response.status === 404, "nonexistent project rejected");

    const rejectedPayload = await api("/api/admin/work-items", {
      method: "POST", token: adminToken,
      body: { kind: "tasks", project_id: ids.project, title: "forbidden client_id", client_id: ids.admin },
    });
    check(rejectedPayload.response.status === 400, "unapproved task fields rejected");
    const clientWrite = await api("/api/admin/work-items", {
      method: "POST", token: clientToken,
      body: { kind: "tasks", project_id: ids.project, title: "unauthorized synthetic task" },
    });
    check(clientWrite.response.status === 403, "ordinary user work-item write denied");

    const taskCreate = await api("/api/admin/work-items", {
      method: "POST", token: adminToken,
      body: { kind: "tasks", project_id: ids.project, title: "Synthetic HTTP task", assignee: "synthetic" },
    });
    check(taskCreate.response.status === 201 && taskCreate.json?.item?.project_id === ids.project, "admin creates task through HTTP API");
    ids.task = taskCreate.json.item.id;
    const taskRead = await api(`/api/admin/work-items?kind=tasks&projectId=${encodeURIComponent(ids.project)}`, { token: adminToken });
    const readTask = taskRead.json?.items?.find((item) => item.id === ids.task);
    check(taskRead.response.status === 200 && readTask?.projects?.id === ids.project, "task read resolves its project relationship");
    const taskPatch = await api("/api/admin/work-items", { method: "PATCH", token: adminToken, body: { kind: "tasks", id: ids.task, changes: { status: "done" } } });
    check(taskPatch.response.status === 200 && taskPatch.json?.item?.status === "done", "admin updates task status through HTTP API");
    const taskMove = await api("/api/admin/work-items", { method: "PATCH", token: adminToken, body: { kind: "tasks", id: ids.task, changes: { project_id: "00000000-0000-4000-8000-000000000000" } } });
    check(taskMove.response.status === 400, "task project reassignment rejected");
    const taskDelete = await api(`/api/admin/work-items?kind=tasks&id=${encodeURIComponent(ids.task)}`, { method: "DELETE", token: adminToken });
    check(taskDelete.response.status === 200 && taskDelete.json?.deleted === true, "admin deletes task through HTTP API");
    ids.task = null;

    const timelineCreate = await api("/api/admin/work-items", {
      method: "POST", token: adminToken,
      body: { kind: "timeline_steps", project_id: ids.project, title: "Synthetic HTTP timeline", status: "upcoming", order_index: 0 },
    });
    check(timelineCreate.response.status === 201 && timelineCreate.json?.item?.project_id === ids.project, "admin creates timeline step through HTTP API");
    ids.timeline = timelineCreate.json.item.id;
    const timelineRead = await api(`/api/admin/work-items?kind=timeline_steps&projectId=${encodeURIComponent(ids.project)}`, { token: adminToken });
    check(timelineRead.response.status === 200 && timelineRead.json?.items?.some((item) => item.id === ids.timeline), "admin reads timeline step through HTTP API");
    const timelinePatch = await api("/api/admin/work-items", { method: "PATCH", token: adminToken, body: { kind: "timeline_steps", id: ids.timeline, changes: { status: "current" } } });
    check(timelinePatch.response.status === 200 && timelinePatch.json?.item?.status === "current", "admin updates timeline step through HTTP API");
    const timelineMove = await api("/api/admin/work-items", { method: "PATCH", token: adminToken, body: { kind: "timeline_steps", id: ids.timeline, changes: { project_id: "00000000-0000-4000-8000-000000000000" } } });
    check(timelineMove.response.status === 400, "timeline project reassignment rejected");
    const timelineDelete = await api(`/api/admin/work-items?kind=timeline_steps&id=${encodeURIComponent(ids.timeline)}`, { method: "DELETE", token: adminToken });
    check(timelineDelete.response.status === 200 && timelineDelete.json?.deleted === true, "admin deletes timeline step through HTTP API");
    ids.timeline = null;

    const adminRead = await service.from("projects").select("id,client_id").eq("id", ids.project).single();
    check(!adminRead.error && adminRead.data?.client_id === ids.client, "local fixture remains attached to its synthetic client");
  } finally {
    if (ids.task) {
      const { error } = await service.from("tasks").delete().eq("id", ids.task);
      if (error) throw new Error("Local task fixture cleanup failed");
    }
    if (ids.timeline) {
      const { error } = await service.from("timeline_steps").delete().eq("id", ids.timeline);
      if (error) throw new Error("Local timeline fixture cleanup failed");
    }
    if (ids.project) {
      const { error } = await service.from("projects").delete().eq("id", ids.project);
      if (error) throw new Error("Local project fixture cleanup failed");
    }
    for (const id of [ids.admin, ids.client]) {
      if (!id) continue;
      assertDisposableWorkItemsFixtureId(id);
      const { error } = await service.auth.admin.deleteUser(id);
      if (error) throw new Error("Local Auth fixture cleanup failed");
      await assertNoProfile(id);
    }
    if (ids.project) {
      await assertNoRows("projects", "id", ids.project);
      await assertNoRows("tasks", "project_id", ids.project);
      await assertNoRows("timeline_steps", "project_id", ids.project);
    }
  }
  for (const label of results) console.log(`PASS: ${label}`);
  console.log(`PASS: ${results.length} real HTTP checks; no external service or non-local database used`);
}

await main();
