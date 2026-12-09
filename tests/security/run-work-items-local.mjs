import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createLocalBrowserProxy } from "./local-browser-proxy.mjs";
import { LAB_API_ORIGIN, NEXT_ORIGIN } from "./next-local-network-guard.mjs";
import { parseLocalLauncherMode } from "./local-launcher-mode.mjs";
import { buildWorkItemsFixturePreflightSql, validateWorkItemsLabFixtureState } from "./work-items-lab-fixture-preflight.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const LAB_ID = "susanoo-wi-http-local-20261104-a1";
const LAB_ROOT = path.join(ROOT, "docs", "security", "diagnostics", `work-items-http-lab-local-20261104-a1`);
const PORTS = { api: 56431, db: 56432, app: 3001, proxy: 3002 };
const EXPECTED_NETWORK = `${LAB_ID}-net`;
const EXPECTED_CONTAINERS = [
  { id: "309c70efb30b3be480893f3ba5c0faf6923ffd99cbe1041f2e1589dee325a7c1", name: `supabase_db_${LAB_ID}`, image: "public.ecr.aws/supabase/postgres:17.6.1.171" },
  { id: "755b226a77403f61b5de31df5573d091d007428cf6f05fb7dd69db69d3e794a1", name: `supabase_kong_${LAB_ID}`, image: "public.ecr.aws/supabase/kong:2.8.1" },
  { id: "d28a27a2f3292ff5628dc408c422413e9ce719bbe975f9accf5ba8588bbde8f1", name: `supabase_auth_${LAB_ID}`, image: "public.ecr.aws/supabase/gotrue:v2.197.0" },
  { id: "930dd6b94f7ea382058abc5853040ccfedc0ed4a851103ea180fcff1082fbdd8", name: `supabase_rest_${LAB_ID}`, image: "public.ecr.aws/supabase/postgrest:v16.5" },
  { id: "ed5daa057d25ad1db2eea79e59790a008a30cdd1ca378feead3dbb8d773708a0", name: `supabase_realtime_${LAB_ID}`, image: "public.ecr.aws/supabase/realtime:v2.147.1" },
  { id: "74d1d72970ddc49a7b404161bdcb93820febf45f3f4d97670ca307cabd676487", name: `supabase_storage_${LAB_ID}`, image: "public.ecr.aws/supabase/storage-api:v1.84.19" },
];
const SAFE_SYSTEM_ENV = [
  "PATH", "PATHEXT", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "USERPROFILE", "HOMEDRIVE", "HOMEPATH",
  "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "COMSPEC",
];
let proxy;
let nextProcess;
let stopping = false;

function safeBaseEnv(extra = {}) {
  const env = {};
  for (const name of SAFE_SYSTEM_ENV) {
    const value = process.env[name] ?? process.env[name.toLowerCase()];
    if (value !== undefined) env[name] = value;
  }
  return { ...env, ...extra };
}

function runCapture(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || ROOT,
    env: options.env || safeBaseEnv(),
    encoding: "utf8",
    windowsHide: true,
    timeout: options.timeout ?? 30000,
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) throw new Error(options.failure || "Local preflight command failed");
  return result.stdout || "";
}

function exactDockerEnv() {
  return safeBaseEnv({ DOCKER_CONTEXT: "desktop-linux" });
}

function assertDockerContext() {
  const env = exactDockerEnv();
  const context = runCapture("docker.exe", ["context", "show"], { env, failure: "Docker Desktop context is not available" }).trim();
  if (context !== "desktop-linux") throw new Error("Docker context is not the authorized local Docker Desktop context");
  const contexts = JSON.parse(runCapture("docker.exe", ["context", "inspect", "desktop-linux"], { env }));
  const endpoint = contexts?.[0]?.Endpoints?.docker?.Host;
  if (typeof endpoint !== "string" || !/dockerDesktopLinuxEngine/i.test(endpoint) || !/^npipe:\/\//i.test(endpoint)) {
    throw new Error("Docker context endpoint is not the local Linux engine");
  }
  return env;
}

function expectedBindings(container) {
  if (container.name === `supabase_kong_${LAB_ID}`) return new Set([`8000/tcp|127.0.0.1|${PORTS.api}`, `8000/tcp|::1|${PORTS.api}`]);
  if (container.name === `supabase_db_${LAB_ID}`) return new Set([`5432/tcp|127.0.0.1|${PORTS.db}`, `5432/tcp|::1|${PORTS.db}`]);
  return new Set();
}

function assertLabIdentity(dockerEnv) {
  const inspect = JSON.parse(runCapture("docker.exe", ["inspect", ...EXPECTED_CONTAINERS.map((c) => c.id)], { env: dockerEnv }));
  if (inspect.length !== EXPECTED_CONTAINERS.length) throw new Error("Authorized local lab container set differs");
  const bindings = [];
  for (let index = 0; index < EXPECTED_CONTAINERS.length; index += 1) {
    const expected = EXPECTED_CONTAINERS[index];
    const actual = inspect[index];
    if (actual.Id !== expected.id || actual.Name !== `/${expected.name}` || actual.Config.Image !== expected.image || actual.State.Status !== "running") {
      throw new Error("Authorized local lab container identity or state differs");
    }
    if (actual.State.Health && actual.State.Health.Status !== "healthy") throw new Error("Authorized local lab container is not healthy");
    const networks = Object.keys(actual.NetworkSettings.Networks || {});
    if (networks.length !== 1 || networks[0] !== EXPECTED_NETWORK) throw new Error("Authorized local lab network attachment differs");
    const mounts = actual.Mounts || [];
    const expectedVolume = expected.name === `supabase_db_${LAB_ID}` ? `supabase_db_${LAB_ID}`
      : expected.name === `supabase_storage_${LAB_ID}` ? `supabase_storage_${LAB_ID}` : null;
    if (mounts.some((mount) => mount.Type !== "volume" || mount.Name !== expectedVolume) || mounts.length !== (expectedVolume ? 1 : 0)) {
      throw new Error("Authorized local lab mount or volume differs");
    }
    for (const [port, rows] of Object.entries(actual.NetworkSettings.Ports || {})) {
      for (const row of rows || []) bindings.push(`${expected.name}|${port}|${row.HostIp}|${row.HostPort}`);
    }
    const expectedSet = expectedBindings(expected);
    const actualSet = new Set(bindings.filter((value) => value.startsWith(`${expected.name}|`)).map((value) => value.split("|").slice(1).join("|")));
    if (actualSet.size !== expectedSet.size || [...expectedSet].some((value) => !actualSet.has(value))) {
      throw new Error("Authorized local lab port bindings differ");
    }
  }
  const network = JSON.parse(runCapture("docker.exe", ["network", "inspect", EXPECTED_NETWORK], { env: dockerEnv }))[0];
  if (network.Name !== EXPECTED_NETWORK || network.Internal ||
      network.Options?.["com.docker.network.bridge.host_binding_ipv4"] !== "127.0.0.1" ||
      network.Options?.["com.docker.network.bridge.enable_ip_masquerade"] !== "false" ||
      network.Options?.["com.docker.network.enable_ipv6"] !== "false") {
    throw new Error("Authorized local lab network isolation settings differ");
  }
  const volumeLines = runCapture("docker.exe", ["volume", "ls", "--format", "{{.Name}}"], { env: dockerEnv }).split(/\r?\n/).filter((line) => line.startsWith(`supabase_`) && line.includes(LAB_ID)).sort();
  const expectedVolumes = [`supabase_db_${LAB_ID}`, `supabase_storage_${LAB_ID}`].sort();
  if (volumeLines.join("|") !== expectedVolumes.join("|")) throw new Error("Authorized local lab volume set differs");
}

function assertHostListeners() {
  if (process.platform !== "win32") throw new Error("This isolated launcher currently supports the authorized Windows host only");
  const ps = "$ports=@(56431,56432); $rows=@(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $ports -contains $_.LocalPort } | Select-Object LocalAddress,LocalPort); $rows | ConvertTo-Json -Compress";
  const output = runCapture("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], { env: safeBaseEnv(), failure: "Windows loopback listener check failed" }).trim();
  const rows = output ? [].concat(JSON.parse(output)) : [];
  const expected = new Set([`127.0.0.1|${PORTS.api}`, `::1|${PORTS.api}`, `127.0.0.1|${PORTS.db}`, `::1|${PORTS.db}`]);
  const actual = new Set(rows.map((row) => `${row.LocalAddress}|${row.LocalPort}`));
  if (actual.size !== expected.size || [...expected].some((value) => !actual.has(value))) throw new Error("Windows listeners are not restricted to the authorized loopback bindings");
}

function cliStatus() {
  const cli = path.join(LAB_ROOT, "supabase.exe");
  if (!existsSync(cli) || !existsSync(path.join(LAB_ROOT, "supabase", "config.toml"))) throw new Error("Authorized local Supabase CLI/configuration is missing");
  const env = safeBaseEnv({
    SUPABASE_HOME: path.join(LAB_ROOT, ".supabase-home"),
    SUPABASE_TELEMETRY_DISABLED: "1",
    SUPABASE_NO_UPDATE_NOTIFIER: "1",
    DOCKER_CONTEXT: "desktop-linux",
  });
  const raw = runCapture(cli, ["status", "--workdir", LAB_ROOT, "--output", "env"], { env, timeout: 60000, failure: "Local Supabase CLI status failed" });
  const values = {};
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*([A-Z][A-Z0-9_]*)=(.*)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, "");
  }
  const api = new URL(values.API_URL || "invalid:");
  const db = new URL(values.DB_URL || "invalid:");
  if (api.href !== `${LAB_API_ORIGIN}/` || db.hostname !== "127.0.0.1" || db.port !== String(PORTS.db) ||
      !values.PUBLISHABLE_KEY || !values.ANON_KEY || !values.SERVICE_ROLE_KEY || !values.JWT_SECRET) {
    throw new Error("Supabase CLI status is not pinned to the authorized local lab");
  }
  return values;
}

function runReadOnlyLabCatalog(dockerEnv) {
  const sql = `SELECT 'relation|'||c.relname||'|'||c.relrowsecurity||'|'||c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=ANY(ARRAY['profiles','projects','tasks','timeline_steps']) AND c.relkind='r' ORDER BY c.relname; ${buildWorkItemsFixturePreflightSql()} SELECT 'publication|'||pubname||'|'||puballtables FROM pg_publication ORDER BY pubname; SELECT 'publication_table|'||pubname||'|'||schemaname||'.'||tablename FROM pg_publication_tables ORDER BY pubname,schemaname,tablename; SELECT 'bucket|'||id||'|'||public FROM storage.buckets ORDER BY id;`;
  const output = runCapture("docker.exe", ["exec", "-i", EXPECTED_CONTAINERS[0].id, "psql", "-U", "postgres", "-d", "postgres", "-X", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", sql], { env: dockerEnv, failure: "Local work-items schema read-only preflight failed" });
  const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const required = new Set(["profiles", "projects", "tasks", "timeline_steps"]);
  for (const line of lines) {
    const [kind, name, rls, forceRls] = line.split("|");
    if (kind === "relation" && required.has(name)) {
      if (rls !== "true" || forceRls !== "false") throw new Error("A required work-items table RLS state differs in the local lab");
      required.delete(name);
    }
  }
  if (required.size) throw new Error("Required work-items schema is incomplete in the local lab");
  const fixtureState = validateWorkItemsLabFixtureState(lines);
  return { lines, fixtureState };
}

async function localGet(url, headers = {}) {
  const parsed = new URL(url);
  if (parsed.origin !== LAB_API_ORIGIN && parsed.origin !== NEXT_ORIGIN) throw new Error("Local health request target changed");
  return fetch(parsed, { headers, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(60000) });
}

async function assertLocalServices(keys) {
  const auth = await localGet(`${LAB_API_ORIGIN}/auth/v1/health`);
  if (!auth.ok) throw new Error("Local Auth health check failed");
  const rest = await localGet(`${LAB_API_ORIGIN}/rest/v1/profiles?select=id&limit=0`, { apikey: keys.PUBLISHABLE_KEY, authorization: `Bearer ${keys.PUBLISHABLE_KEY}` });
  if (!rest.ok) throw new Error("Local PostgREST check failed");
  const storage = await localGet(`${LAB_API_ORIGIN}/storage/v1/status`, { apikey: keys.PUBLISHABLE_KEY, authorization: `Bearer ${keys.PUBLISHABLE_KEY}` });
  if (!storage.ok) throw new Error("Local Storage health check failed");
}

function reservePort(port, host) {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", () => reject(new Error(`Required local port ${port} is not available (busy or reserved)`)));
    server.listen(port, host, () => server.close((error) => error ? reject(error) : resolve()));
  });
}

function createExecutionSnapshot() {
  const root = path.join(LAB_ROOT, "next-executions");
  mkdirSync(root, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
  const execution = path.join(root, `next-${stamp}-${process.pid}`);
  mkdirSync(execution, { recursive: false });
  const safeCopy = (source, destination) => cpSync(source, destination, {
    recursive: true,
    filter: (entry) => !/^\.env(?:\.|$)/i.test(path.basename(entry)),
  });
  safeCopy(path.join(ROOT, "src"), path.join(execution, "src"));
  safeCopy(path.join(ROOT, "public"), path.join(execution, "public"));
  for (const file of ["package.json", "package-lock.json", "next.config.ts", "next-env.d.ts", "tsconfig.json", "postcss.config.mjs", ".gitignore"]) {
    const source = path.join(ROOT, file);
    if (existsSync(source) && !/^\.env(?:\.|$)/i.test(file)) cpSync(source, path.join(execution, file));
  }
  const config = JSON.parse(readFileSync(path.join(execution, "package.json"), "utf8"));
  config.scripts = { dev: "next dev --hostname 127.0.0.1 --port 3001" };
  writeFileSync(path.join(execution, "package.json"), `${JSON.stringify(config, null, 2)}\n`, { flag: "w" });
  const nextConfigPath = path.join(execution, "next.config.ts");
  const nextConfig = readFileSync(nextConfigPath, "utf8");
  if (!nextConfig.includes("/* config options here */")) throw new Error("Next config changed; refusing to rewrite the isolated execution copy automatically");
  writeFileSync(nextConfigPath, nextConfig.replace("/* config options here */", `turbopack: { root: ${JSON.stringify(ROOT)} },`), { flag: "w" });
  cpSync(path.join(ROOT, "tests", "security", "next-local-network-guard.mjs"), path.join(execution, "next-local-network-guard.mjs"));
  cpSync(path.join(ROOT, "tests", "security", "next-local-network-preload.mjs"), path.join(execution, "next-local-network-preload.mjs"));
  const containsEnvFile = (directory) => readdirSync(directory, { withFileTypes: true }).some((entry) =>
    /^\.env(?:\.|$)/i.test(entry.name) || (entry.isDirectory() && containsEnvFile(path.join(directory, entry.name))));
  if (containsEnvFile(execution)) throw new Error("Sensitive environment file found in the execution snapshot");
  return execution;
}

function buildSafeAppEnv(keys, guardPath) {
  const env = safeBaseEnv({
    NODE_ENV: "development",
    VERCEL_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXT_PUBLIC_SUPABASE_URL: LAB_API_ORIGIN,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.PUBLISHABLE_KEY,
    SUPABASE_SERVICE_ROLE_KEY: keys.SERVICE_ROLE_KEY,
    MERCADO_PAGO_SANDBOX: "false",
    NODE_OPTIONS: `--import=${pathToFileURL(guardPath).href}`,
  });
  return env;
}

function waitForChild(child) {
  return new Promise((resolve) => child.once("exit", (code, signal) => resolve({ code, signal })));
}

async function waitForNext(child) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    if (child.exitCode !== null) throw new Error("Next.js exited before becoming ready");
    try {
      const response = await localGet(`${NEXT_ORIGIN}/api/admin/work-items?kind=tasks`);
      if (response.status === 403) return;
    } catch { /* Wait for the local dev server to bind and compile its route. */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Next.js local health check timed out");
}

function proxyRequest(target) {
  return new Promise((resolve, reject) => {
    const request = http.request({ hostname: "127.0.0.1", port: PORTS.proxy, method: "GET", path: target }, (response) => {
      response.resume();
      response.once("end", () => resolve(response.statusCode));
    });
    request.once("error", reject);
    request.end();
  });
}

function proxyConnectStatus(host) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(PORTS.proxy, "127.0.0.1");
    let buffer = "";
    const timer = setTimeout(() => { socket.destroy(); reject(new Error("Browser proxy CONNECT check timed out")); }, 3000);
    socket.once("connect", () => socket.write(`CONNECT ${host} HTTP/1.1\r\nHost: ${host}\r\n\r\n`));
    socket.once("data", (chunk) => {
      buffer += chunk.toString("ascii");
      clearTimeout(timer);
      socket.destroy();
      resolve(buffer.split("\r\n", 1)[0]);
    });
    socket.once("error", (error) => { clearTimeout(timer); reject(error); });
  });
}

function runHttpSuite(execution, env, keys) {
  const testPath = path.join(ROOT, "tests", "security", "work-items-next-http.test.mjs");
  if (!existsSync(testPath)) throw new Error("Local Next.js HTTP regression suite is missing");
  const testEnv = {
    ...env,
    LOCAL_SUPABASE_URL: LAB_API_ORIGIN,
    LOCAL_SUPABASE_ANON_KEY: keys.ANON_KEY,
    LOCAL_SUPABASE_SERVICE_KEY: keys.SERVICE_ROLE_KEY,
  };
  const result = spawnSync(process.execPath, [testPath], { cwd: execution, env: testEnv, stdio: "inherit", windowsHide: true, timeout: 180000 });
  if (result.error || result.status !== 0) throw new Error("Real HTTP work-items regression suite failed; inspect sanitized test output above");
}

function assertServiceKeyNotBundled(execution, serviceKey) {
  const bundleRoot = path.join(execution, ".next", "dev", "static");
  if (!existsSync(bundleRoot)) throw new Error("Next.js client bundle was not generated");
  const scan = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) scan(target);
      else if (entry.isFile() && /\.(?:js|mjs|json)$/i.test(entry.name) && readFileSync(target, "utf8").includes(serviceKey)) {
        throw new Error("Local service role key was found in a browser bundle");
      }
    }
  };
  scan(bundleRoot);
}

async function stop() {
  if (stopping) return;
  stopping = true;
  if (nextProcess && nextProcess.exitCode === null) {
    nextProcess.kill("SIGINT");
    await Promise.race([waitForChild(nextProcess), new Promise((resolve) => setTimeout(resolve, 10000))]);
    if (nextProcess.exitCode === null && process.platform === "win32") {
      spawnSync("taskkill.exe", ["/PID", String(nextProcess.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    }
  }
  await proxy?.close();
}

async function main() {
  const mode = parseLocalLauncherMode(process.argv.slice(2));
  if (path.resolve(process.cwd()) !== ROOT) throw new Error("Run this launcher from the SUSANOO workspace root");
  if (!existsSync(LAB_ROOT)) throw new Error("The authorized local Supabase lab is missing");
  const dockerEnv = assertDockerContext();
  assertLabIdentity(dockerEnv);
  assertHostListeners();
  const { lines: labLines, fixtureState } = runReadOnlyLabCatalog(dockerEnv);
  const keys = cliStatus();
  await assertLocalServices(keys);
  for (const port of [PORTS.app, PORTS.proxy]) await reservePort(port, "127.0.0.1");
  const execution = createExecutionSnapshot();
  const env = buildSafeAppEnv(keys, path.join(execution, "next-local-network-preload.mjs"));
  const { assertLocalRuntimeEnvironment } = await import("./next-local-network-guard.mjs");
  assertLocalRuntimeEnvironment(env);

  proxy = createLocalBrowserProxy();
  await proxy.listen();
  const nextBin = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(nextBin)) throw new Error("Next.js is not installed in the workspace node_modules");
  nextProcess = spawn(process.execPath, [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(PORTS.app)], {
    cwd: execution,
    env,
    stdio: "inherit",
    windowsHide: true,
  });
  nextProcess.once("error", () => { void stop(); });
  await waitForNext(nextProcess);
  console.log(`PASS: isolated Next.js is ready at ${NEXT_ORIGIN}`);
  console.log("PASS: browser proxy permits only the local app and Supabase gateway; outbound HTTP and HTTPS are blocked");
  console.log("PASS: server environment contains only local Supabase keys; payments, Vercel and Gemini credentials are absent");
  console.log(`PASS: work-items schema/RLS verified; preflight state=${fixtureState}`);
  console.log(`PASS: local schema catalog checked (${labLines.filter((line) => line.startsWith("relation|")).length} required relations; no sensitive values logged)`);
  for (const route of ["/", "/admin/login"]) {
    const page = await localGet(`${NEXT_ORIGIN}${route}`);
    if (page.status !== 200) throw new Error(`Local browser route smoke test failed for ${route}`);
  }
  console.log("PASS: local browser routes / and /admin/login returned HTTP 200");
  if (await proxyRequest("http://localhost:3001/") !== 200 || await proxyRequest(`${LAB_API_ORIGIN}/auth/v1/health`) !== 200) {
    throw new Error("Browser proxy failed to forward an approved local destination");
  }
  if (await proxyRequest("http://example.com/") !== 403 || await proxyRequest("https://api.mercadopago.com/v1/orders") !== 403 ||
      await proxyRequest("http://127.0.0.1:56432/") !== 403) {
    throw new Error("Browser proxy accepted a remote or database destination");
  }
  const connectStatus = await proxyConnectStatus("api.mercadopago.com:443");
  if (connectStatus !== "HTTP/1.1 403 Forbidden") throw new Error("Browser proxy accepted an external HTTPS tunnel");
  console.log("PASS: browser proxy forwards only local app/Auth traffic and blocks external HTTP, HTTPS CONNECT and direct PostgreSQL access");
  assertServiceKeyNotBundled(execution, keys.SERVICE_ROLE_KEY);
  console.log("PASS: local service role key is absent from generated browser bundles");
  if (mode === "http-tests") {
    runHttpSuite(execution, env, keys);
    console.log("PASS: explicit HTTP admin work-items tests completed and their temporary Auth/project/task/timeline fixtures were cleaned");
  } else {
    console.log("PASS: app-only mode; HTTP integration suite skipped and no Auth/work-items fixtures were written by launcher startup");
  }
  console.log(`Execution snapshot: ${execution}`);
  console.log("Open the isolated browser with: powershell -NoProfile -ExecutionPolicy Bypass -File tests/security/open-work-items-local-browser.ps1");
  console.log("Stop the local app with Ctrl+C. The isolated database and lab containers will remain running.");
  await waitForChild(nextProcess);
  await stop();
}

process.once("SIGINT", () => { void stop().then(() => process.exit(130)); });
process.once("SIGTERM", () => { void stop().then(() => process.exit(143)); });

main().catch(async (error) => {
  console.error(`HOLD: ${error instanceof Error ? error.message : "Local launcher failed"}`);
  await stop();
  process.exitCode = 1;
});
