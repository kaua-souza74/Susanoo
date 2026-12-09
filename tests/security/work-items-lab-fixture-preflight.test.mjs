import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { parseLocalLauncherMode } from "./local-launcher-mode.mjs";
import {
  assertDisposableWorkItemsFixtureId,
  buildWorkItemsFixturePreflightSql,
  isPreservedWorkItemsFixtureId,
  PRESERVED_WORK_ITEMS_FIXTURES,
  validateWorkItemsLabFixtureState,
} from "./work-items-lab-fixture-preflight.mjs";

const fixtureLabels = [
  "auth_admin", "auth_client", "auth_extra", "profiles_total", "profiles_admin",
  "profiles_client", "profiles_extra", "profiles_unlinked", "profiles_privileged",
];

function preflightLines({ rows = "2|2|0|0|0", counts = {} } = {}) {
  return [
    `rows|${rows}`,
    ...fixtureLabels.map((label) => `fixture|${label}|${counts[label] ?? 0}`),
  ];
}

function preservedFixtureLines() {
  return preflightLines({ counts: {
    auth_admin: 1,
    auth_client: 1,
    profiles_total: 2,
    profiles_admin: 1,
    profiles_client: 1,
  } });
}

test("accepts only the completely empty Auth/work-items state", () => {
  assert.equal(validateWorkItemsLabFixtureState(preflightLines({ rows: "0|0|0|0|0" })), "empty");
});

test("accepts the exact two pinned synthetic Auth fixtures and their matching client profiles", () => {
  assert.equal(validateWorkItemsLabFixtureState(preservedFixtureLines()), "preserved-synthetic-fixtures");
});

test("rejects a mismatched or adulterated fixture identity marker", () => {
  const lines = preservedFixtureLines().map((line) => line === "fixture|auth_admin|1" ? "fixture|auth_admin|0" : line);
  assert.throws(() => validateWorkItemsLabFixtureState(lines), /unexpected Auth or work-items rows/);
});

test("rejects a client with trusted administrative authority or privileged profile role", () => {
  const appMetadataSpoof = preservedFixtureLines().map((line) => line === "fixture|auth_client|1" ? "fixture|auth_client|0" : line);
  assert.throws(() => validateWorkItemsLabFixtureState(appMetadataSpoof), /unexpected Auth or work-items rows/);
  const privilegedProfile = preservedFixtureLines().map((line) => line === "fixture|profiles_privileged|0" ? "fixture|profiles_privileged|1" : line);
  assert.throws(() => validateWorkItemsLabFixtureState(privilegedProfile), /unexpected Auth or work-items rows/);
});

test("rejects additional Auth users and profiles, including unlinked profiles", () => {
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ rows: "3|2|0|0|0", counts: { auth_admin: 1, auth_client: 1, auth_extra: 1, profiles_total: 2, profiles_admin: 1, profiles_client: 1 } })), /unexpected Auth or work-items rows/);
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ rows: "2|3|0|0|0", counts: { auth_admin: 1, auth_client: 1, profiles_total: 3, profiles_admin: 1, profiles_client: 1, profiles_extra: 1 } })), /unexpected Auth or work-items rows/);
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ counts: { auth_admin: 1, auth_client: 1, profiles_total: 2, profiles_admin: 1, profiles_client: 1, profiles_unlinked: 1 } })), /unexpected Auth or work-items rows/);
});

test("rejects any pre-existing project, task, or timeline row", () => {
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ rows: "2|2|1|0|0", counts: { auth_admin: 1, auth_client: 1, profiles_total: 2, profiles_admin: 1, profiles_client: 1 } })), /unexpected Auth or work-items rows/);
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ rows: "2|2|0|1|0", counts: { auth_admin: 1, auth_client: 1, profiles_total: 2, profiles_admin: 1, profiles_client: 1 } })), /unexpected Auth or work-items rows/);
  assert.throws(() => validateWorkItemsLabFixtureState(preflightLines({ rows: "2|2|0|0|1", counts: { auth_admin: 1, auth_client: 1, profiles_total: 2, profiles_admin: 1, profiles_client: 1 } })), /unexpected Auth or work-items rows/);
});

test("SQL pins both fixture UUIDs and validates synthetic markers and trusted authority", () => {
  const sql = buildWorkItemsFixturePreflightSql();
  assert.match(sql, new RegExp(PRESERVED_WORK_ITEMS_FIXTURES.adminId));
  assert.match(sql, new RegExp(PRESERVED_WORK_ITEMS_FIXTURES.clientId));
  assert.match(sql, /Synthetic local work-items admin/);
  assert.match(sql, /Synthetic local client/);
  assert.match(sql, /raw_app_meta_data->>'is_admin'='true'/);
  assert.match(sql, /raw_app_meta_data->>'is_admin' IS DISTINCT FROM 'true'/);
  assert.match(sql, /raw_user_meta_data->>'role'='admin'/);
  assert.ok(sql.split(";").filter(Boolean).every((statement) => /^\s*SELECT\b/i.test(statement)));
});

test("HTTP suite refuses to delete either preserved ID and only tracks fresh Auth API results", () => {
  const source = readFileSync(new URL("./work-items-next-http.test.mjs", import.meta.url), "utf8");
  assert.match(source, /assertDisposableWorkItemsFixtureId\(data\.user\.id\)/);
  assert.match(source, /assertDisposableWorkItemsFixtureId\(id\);\s*const \{ error \} = await service\.auth\.admin\.deleteUser\(id\)/);
  for (const id of Object.values(PRESERVED_WORK_ITEMS_FIXTURES)) assert.ok(!source.includes(id));
});

test("preserved fixture IDs cannot enter the HTTP cleanup path", () => {
  for (const id of Object.values(PRESERVED_WORK_ITEMS_FIXTURES)) {
    assert.equal(isPreservedWorkItemsFixtureId(id), true);
    assert.throws(() => assertDisposableWorkItemsFixtureId(id), /Refusing to delete/);
  }
  assert.equal(isPreservedWorkItemsFixtureId("00000000-0000-4000-8000-000000000001"), false);
  assert.doesNotThrow(() => assertDisposableWorkItemsFixtureId("00000000-0000-4000-8000-000000000001"));
});

test("default launcher mode is app-only and HTTP writes require an explicit flag", () => {
  assert.equal(parseLocalLauncherMode([]), "app-only");
  assert.equal(parseLocalLauncherMode(["--run-http-tests"]), "http-tests");
  assert.throws(() => parseLocalLauncherMode(["--run-http-tests", "unexpected"]), /Unsupported local launcher argument/);
  const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
  assert.equal(packageJson.scripts["dev:local"], "node tests/security/run-work-items-local.mjs");
  assert.equal(packageJson.scripts["test:work-items:http:local"], "node tests/security/run-work-items-local.mjs --run-http-tests");
  const launcher = readFileSync(new URL("./run-work-items-local.mjs", import.meta.url), "utf8");
  assert.match(launcher, /if \(mode === "http-tests"\) \{\s*runHttpSuite\(execution, env, keys\);/);
  assert.match(launcher, /else \{\s*console\.log\("PASS: app-only mode; HTTP integration suite skipped/);
});
