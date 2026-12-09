import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  LIKED_PROJECT_SELECT,
  PUBLIC_DEVELOPER_SELECT,
  loadLikedProjects,
  loadPublicDevelopers,
  setProjectLike,
} from "../src/lib/profile-social.mjs";

function mockSupabase(result) {
  const calls = [];
  const builder = {
    select(columns) { calls.push(["select", columns]); return this; },
    eq(column, value) { calls.push(["eq", column, value]); return this; },
    or(filter) { calls.push(["or", filter]); return this; },
    order(column, options) { calls.push(["order", column, options]); return this; },
    insert(values) { calls.push(["insert", values]); return this; },
    delete() { calls.push(["delete"]); return this; },
    maybeSingle() { calls.push(["maybeSingle"]); return Promise.resolve(result); },
    single() { calls.push(["single"]); return Promise.resolve(result); },
    then(resolve, reject) { return Promise.resolve(result).then(resolve, reject); },
  };
  return { calls, client: { from(table) { calls.push(["from", table]); return builder; } } };
}

test("likes embed uses the known project FK and only existing public project fields", async () => {
  const { client, calls } = mockSupabase({
    data: [{ project: { id: "p1", name: "Site", cover_url: null, deploy_url: "https://example.test" } }],
    error: null,
  });

  const projects = await loadLikedProjects(client, "user-1");
  assert.deepEqual(projects, [{ id: "p1", name: "Site", cover_url: "", deploy_url: "https://example.test" }]);
  assert.equal(calls.find(([name]) => name === "select")[1], LIKED_PROJECT_SELECT);
  assert.match(LIKED_PROJECT_SELECT, /likes_project_id_fkey/);
  assert.doesNotMatch(LIKED_PROJECT_SELECT, /price|email|likes_private/);
  assert.ok(calls.some(([name, column, value]) => name === "eq" && column === "user_id" && value === "user-1"));
});

test("likes load reports Supabase errors instead of showing an empty list", async () => {
  const { client } = mockSupabase({ data: null, error: { message: "permission denied" } });
  await assert.rejects(loadLikedProjects(client, "user-1"), /Não foi possível carregar/);
});

test("like insert is confirmed before success is returned", async () => {
  const { client, calls } = mockSupabase({ data: { project_id: "p1" }, error: null });
  assert.equal(await setProjectLike(client, "user-1", "p1", false), true);
  assert.ok(calls.some(([name, values]) => name === "insert" && values.user_id === "user-1" && values.project_id === "p1"));
  assert.ok(calls.some(([name, columns]) => name === "select" && columns === "project_id"));
});

test("failed insert and delete do not report success", async () => {
  const failedInsert = mockSupabase({ data: null, error: { message: "RLS denied" } });
  await assert.rejects(setProjectLike(failedInsert.client, "user-1", "p1", false), /Não foi possível salvar/);

  const failedDelete = mockSupabase({ data: null, error: { message: "RLS denied" } });
  await assert.rejects(setProjectLike(failedDelete.client, "user-1", "p1", true), /Não foi possível remover/);

  const noRowsDeleted = mockSupabase({ data: null, error: null });
  assert.equal(await setProjectLike(noRowsDeleted.client, "user-1", "p1", true), false, "an already absent favorite remains absent");
});

test("anonymous, client, and developer directories use only the public projection", async () => {
  const roles = ["anon", "client", "developer"];
  const profileRows = [
    { id: "d1", role: "developer", name: "Dev", created_at: "2026-01-01", bio: null, location: null, avatar_url: null, skills: [], education: null, rating: 5, reviews: 0, verified: false },
    { id: "c1", role: "client", name: "Client" },
  ];

  for (const role of roles) {
    const { client, calls } = mockSupabase({ data: profileRows, error: null });
    const developers = await loadPublicDevelopers(client);
    assert.deepEqual(developers.map(({ id }) => id), ["d1"], `${role} sees only developer profiles`);
    assert.deepEqual(calls.find(([name]) => name === "from"), ["from", "public_profiles"]);
    const selected = calls.find(([name]) => name === "select")[1];
    assert.equal(selected, PUBLIC_DEVELOPER_SELECT);
    assert.doesNotMatch(selected, /email|phone|likes_private|onboarding_completed/);
    assert.ok(!calls.some(([name, table]) => name === "from" && table === "profiles"));
  }
});

test("directory errors are distinct from a legitimately empty directory", async () => {
  const { client } = mockSupabase({ data: null, error: { message: "view unavailable" } });
  await assert.rejects(loadPublicDevelopers(client), /Não foi possível carregar o diretório/);

  const empty = mockSupabase({ data: [], error: null });
  assert.deepEqual(await loadPublicDevelopers(empty.client), []);
});

test("components use the safe query helpers and expose database failures", async () => {
  const [profile, discovery, directory] = await Promise.all([
    readFile(new URL("../src/components/workspace/ProfilePage.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/workspace/DiscoverWorkspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../src/components/workspace/DevelopersPage.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(profile, /loadLikedProjects\(supabase, user\.id\)/);
  assert.match(profile, /likesError/);
  assert.doesNotMatch(profile, /projects\(id,\s*name,\s*price/);
  assert.match(profile, /setLikesPrivate\(previousValue\)/);
  assert.match(profile, /Não foi possível salvar a privacidade das curtidas/);
  assert.match(discovery, /await setProjectLike\(supabase, userId, project\.id/);
  assert.match(discovery, /likesLoadError/);
  assert.ok(discovery.indexOf("await setProjectLike(supabase, userId, project.id") < discovery.indexOf("setLikedProjectIds(nextLikedProjects)"));
  assert.match(directory, /loadPublicDevelopers\(supabase\)/);
  assert.match(directory, /setLoadError\(true\)/);
  assert.doesNotMatch(directory, /from\("profiles"\)/);
});
