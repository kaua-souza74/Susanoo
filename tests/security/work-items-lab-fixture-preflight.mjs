export const PRESERVED_WORK_ITEMS_FIXTURES = Object.freeze({
  adminId: "d5dadfcd-daa2-4a8e-8fe4-7e527d597864",
  clientId: "c9eb3b8d-1955-45b5-8b2c-978ec5367d6c",
});

const { adminId, clientId } = PRESERVED_WORK_ITEMS_FIXTURES;

export function isPreservedWorkItemsFixtureId(id) {
  return id === adminId || id === clientId;
}

export function assertDisposableWorkItemsFixtureId(id) {
  if (isPreservedWorkItemsFixtureId(id)) {
    throw new Error("Refusing to delete a preserved local work-items Auth fixture");
  }
}

export function buildWorkItemsFixturePreflightSql() {
  return `
SELECT 'rows|'||(SELECT count(*) FROM auth.users)||'|'||(SELECT count(*) FROM public.profiles)||'|'||(SELECT count(*) FROM public.projects)||'|'||(SELECT count(*) FROM public.tasks)||'|'||(SELECT count(*) FROM public.timeline_steps);
SELECT 'fixture|auth_admin|'||count(*) FROM auth.users
 WHERE id='${adminId}'::uuid
   AND email ~ '^admin-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example[.]invalid$'
   AND raw_user_meta_data->>'full_name'='Synthetic local work-items admin'
   AND NOT (raw_user_meta_data ? 'role')
   AND NOT (raw_user_meta_data ? 'is_admin')
   AND raw_app_meta_data->>'is_admin'='true';
SELECT 'fixture|auth_client|'||count(*) FROM auth.users
 WHERE id='${clientId}'::uuid
   AND email ~ '^client-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@example[.]invalid$'
   AND raw_user_meta_data->>'full_name'='Synthetic local client'
   AND raw_user_meta_data->>'role'='admin'
   AND raw_user_meta_data->>'is_admin'='true'
   AND raw_app_meta_data->>'is_admin' IS DISTINCT FROM 'true'
   AND raw_app_meta_data->>'role' IS DISTINCT FROM 'admin';
SELECT 'fixture|auth_extra|'||count(*) FROM auth.users WHERE id NOT IN ('${adminId}'::uuid,'${clientId}'::uuid);
SELECT 'fixture|profiles_total|'||count(*) FROM public.profiles;
SELECT 'fixture|profiles_admin|'||count(*) FROM public.profiles WHERE id='${adminId}'::uuid AND role='client';
SELECT 'fixture|profiles_client|'||count(*) FROM public.profiles WHERE id='${clientId}'::uuid AND role='client';
SELECT 'fixture|profiles_extra|'||count(*) FROM public.profiles WHERE id NOT IN ('${adminId}'::uuid,'${clientId}'::uuid);
SELECT 'fixture|profiles_unlinked|'||count(*) FROM public.profiles p LEFT JOIN auth.users u ON u.id=p.id WHERE u.id IS NULL;
SELECT 'fixture|profiles_privileged|'||count(*) FROM public.profiles WHERE role IS DISTINCT FROM 'client';`;
}

const EXPECTED_EMPTY_FIXTURES = Object.freeze({
  auth_admin: 0,
  auth_client: 0,
  auth_extra: 0,
  profiles_total: 0,
  profiles_admin: 0,
  profiles_client: 0,
  profiles_extra: 0,
  profiles_unlinked: 0,
  profiles_privileged: 0,
});

const EXPECTED_PRESERVED_FIXTURES = Object.freeze({
  auth_admin: 1,
  auth_client: 1,
  auth_extra: 0,
  profiles_total: 2,
  profiles_admin: 1,
  profiles_client: 1,
  profiles_extra: 0,
  profiles_unlinked: 0,
  profiles_privileged: 0,
});

function readExactlyOneValue(lines, prefix) {
  const matches = lines.filter((line) => line.startsWith(prefix));
  if (matches.length !== 1) throw new Error("Local work-items fixture preflight returned an ambiguous result");
  const value = matches[0].slice(prefix.length);
  if (!/^\d+$/.test(value)) throw new Error("Local work-items fixture preflight returned an invalid count");
  return Number(value);
}

function hasExpectedFixtureCounts(lines, expected) {
  return Object.entries(expected).every(([name, value]) => readExactlyOneValue(lines, `fixture|${name}|`) === value);
}

export function validateWorkItemsLabFixtureState(lines) {
  const rowLine = lines.filter((line) => line.startsWith("rows|"));
  if (rowLine.length !== 1) throw new Error("Local work-items fixture preflight returned an ambiguous row count");
  const rows = rowLine[0].split("|").slice(1).map((value) => /^\d+$/.test(value) ? Number(value) : NaN);
  if (rows.length !== 5 || rows.some((value) => !Number.isInteger(value))) {
    throw new Error("Local work-items fixture preflight returned invalid row counts");
  }

  if (rows.every((value) => value === 0) && hasExpectedFixtureCounts(lines, EXPECTED_EMPTY_FIXTURES)) return "empty";
  if (rows.join("|") === "2|2|0|0|0" && hasExpectedFixtureCounts(lines, EXPECTED_PRESERVED_FIXTURES)) {
    return "preserved-synthetic-fixtures";
  }
  throw new Error("The authorized local lab contains unexpected Auth or work-items rows");
}
