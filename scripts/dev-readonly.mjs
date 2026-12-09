import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require("@next/env");

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_SUPABASE_REF = "dgbubqnzzttdkmlnifsa";
const PUBLISHABLE_PREFLIGHT_TIMEOUT_MS = 20_000;
const DISABLED_MARKER = "SUSANOO_DEV_FEATURE_DISABLED";
const PRIVATE_OR_FINANCIAL_KEYS = [
  "MERCADO_PAGO_ACCESS_TOKEN",
  "MERCADO_PAGO_ORDERS_ACCESS_TOKEN",
  "MERCADO_PAGO_ORDERS_WEBHOOK_SECRET",
  "MERCADO_PAGO_ORDERS_APPLICATION_ID",
  "NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY",
  "NEXT_PUBLIC_MERCADO_PAGO_ORDERS_PUBLIC_KEY",
  "NEXT_PUBLIC_GEMINI_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "VERCEL_TOKEN",
  "VERCEL_OIDC_TOKEN",
];

export function buildSafeDevEnvironment(source, guardUrl) {
  const env = { ...source };
  for (const key of PRIVATE_OR_FINANCIAL_KEYS) env[key] = DISABLED_MARKER;
  env.SUSANOO_DEV_READ_ONLY = "true";
  env.NEXT_PUBLIC_SUSANOO_DEV_READ_ONLY = "true";
  // Functional testing permits user-triggered business operations. Keep the
  // existing automatic-write and financial gates enabled independently.
  env.SUSANOO_DEV_BUSINESS_WRITES = "true";
  env.NEXT_PUBLIC_SUSANOO_DEV_BUSINESS_WRITES = "true";
  env.NEXT_TELEMETRY_DISABLED = "1";
  // Node 24 uses the OS trust store, retaining certificate verification.
  // Windows/enterprise CAs must work for both the preflight and Next server.
  env.NODE_USE_SYSTEM_CA = "1";
  env.MERCADO_PAGO_SANDBOX = "false";
  env.NODE_OPTIONS = `--import=${guardUrl}`;
  return env;
}

export function validateConfiguredSupabase(env) {
  let url;
  try {
    url = new URL(env.NEXT_PUBLIC_SUPABASE_URL || "");
  } catch {
    throw new Error("HOLD: NEXT_PUBLIC_SUPABASE_URL está ausente ou inválida.");
  }
  if (
    url.protocol !== "https:" ||
    url.hostname !== `${EXPECTED_SUPABASE_REF}.supabase.co` ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error("HOLD: URL do Supabase não corresponde ao projeto autorizado para leitura.");
  }
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "")) {
    throw new Error("HOLD: chave pública Supabase ausente ou em formato inesperado.");
  }
  return url;
}

export function getSupabaseEnvironmentOverrides(env) {
  return ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"]
    .filter((name) => Object.prototype.hasOwnProperty.call(env, name));
}

function networkFailureCategory(error) {
  const causes = [];
  let current = error;
  for (let depth = 0; current && depth < 4; depth += 1) {
    causes.push(current);
    current = current.cause;
  }

  if (causes.some((cause) => cause.name === "AbortError" || cause.code === "ABORT_ERR")) {
    return "timeout";
  }

  const codes = causes.map((cause) => String(cause.code || "").toUpperCase());
  if (codes.some((code) => code.includes("PROXY"))) return "proxy";
  if (codes.some((code) => ["ENOTFOUND", "EAI_AGAIN", "EAI_FAIL"].includes(code))) return "DNS";
  if (codes.some((code) => code.startsWith("ERR_TLS") || code.includes("CERT"))) return "TLS";
  if (codes.some((code) => ["ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT"].includes(code))) return "timeout";
  if (codes.some((code) => [
    "ECONNREFUSED", "ECONNRESET", "EACCES", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_SOCKET",
  ].includes(code))) return "conectividade";
  return "rede/proxy";
}

function authenticationErrorCode(response) {
  const code = response.headers.get("sb-error-code") || "";
  return /^[A-Z0-9_]{1,80}$/.test(code) ? `; código ${code}` : "";
}

export async function verifyPublishableKeyForProject(
  env,
  fetchImpl = fetch,
  timeoutMs = PUBLISHABLE_PREFLIGHT_TIMEOUT_MS,
) {
  const projectUrl = validateConfiguredSupabase(env);
  const probeUrl = new URL("/rest/v1/projects", projectUrl);
  probeUrl.searchParams.set("select", "id");
  probeUrl.searchParams.set("limit", "0");
  const controller = new AbortController();
  let preflightTimeoutExpired = false;
  const timeout = setTimeout(() => {
    preflightTimeoutExpired = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetchImpl(probeUrl, {
      method: "GET",
      headers: {
        apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        accept: "application/json",
      },
      cache: "no-store",
      redirect: "manual",
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      const code = authenticationErrorCode(response);
      await response.body?.cancel().catch(() => {});
      throw new Error(
        `HOLD: consulta sem linhas a public.projects foi negada (HTTP ${response.status}${code}); isso pode indicar tipo de chave, grant SELECT de anon, exposição da tabela ou policy RLS. A resposta não prova, isoladamente, que a chave publishable é inválida.`,
      );
    }
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      throw new Error("HOLD: endpoint REST do projeto não foi encontrado (HTTP 404).");
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`HOLD: endpoint REST respondeu HTTP ${response.status}; preflight não aprovado.`);
    }
    const contentType = response.headers.get("content-type") || "";
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
      await response.body?.cancel().catch(() => {});
      throw new Error("HOLD: consulta a public.projects não retornou Content-Type JSON.");
    }
    let body;
    try {
      body = await response.json();
    } catch {
      throw new Error("HOLD: consulta a public.projects retornou JSON inválido.");
    }
    if (!Array.isArray(body) || body.length !== 0) {
      throw new Error("HOLD: consulta a public.projects não retornou uma lista JSON vazia; nenhum registro foi exibido.");
    }
    return true;
  } catch (error) {
    if (preflightTimeoutExpired) {
      throw new Error(
        `HOLD: consulta sem linhas a public.projects excedeu ${timeoutMs} ms; nenhuma conclusão sobre a chave foi possível.`,
      );
    }
    if (error instanceof Error && error.message.startsWith("HOLD:")) throw error;
    throw new Error(
      `HOLD: falha de ${networkFailureCategory(error)} ao validar Supabase; nenhuma conclusão sobre a chave foi possível.`,
    );
  } finally {
    clearTimeout(timeout);
  }
}

export function assertSafeNextDevArguments(args) {
  const allowed = new Set([
    "--help", "-h", "--webpack", "--turbopack", "--disable-source-maps",
    "--no-server-fast-refresh", "--experimental-next-config-strip-types",
  ]);
  if (args.some((arg) => !allowed.has(arg))) {
    throw new Error("HOLD: argumentos adicionais não permitidos; o launcher fixa o diretório e 127.0.0.1:3000.");
  }
}

export async function startReadOnlyDevelopment(args = process.argv.slice(2)) {
  process.chdir(ROOT);
  process.env.NODE_ENV = "development";
  const inheritedSupabaseOverrides = getSupabaseEnvironmentOverrides(process.env);
  loadEnvConfig(ROOT, true, { info() {}, error() {} });
  if (inheritedSupabaseOverrides.length > 0) {
    console.info(
      `Supabase preflight usa variáveis herdadas do processo (sobrepõem arquivos .env): ${inheritedSupabaseOverrides.join(", ")}`,
    );
  } else {
    console.info("Supabase preflight sem overrides herdados; configuração resolvida pelos arquivos .env do Next.js.");
  }
  assertSafeNextDevArguments(args);
  await verifyPublishableKeyForProject(process.env);

  const guardPath = path.join(ROOT, "scripts", "dev-readonly-network-guard.mjs");
  const nextPath = path.join(ROOT, "node_modules", "next", "dist", "bin", "next");
  if (!existsSync(guardPath) || !existsSync(nextPath)) {
    throw new Error("HOLD: launcher ou Next.js não está disponível na worktree.");
  }

  const childEnv = buildSafeDevEnvironment(process.env, pathToFileURL(guardPath).href);
  console.info("Desenvolvimento funcional: ações manuais gravam no Supabase configurado. Pagamentos e reconciliação continuam desativados.");
  childEnv.NODE_ENV = "development";
  childEnv.PORT = "3000";
  const child = spawn(
    process.execPath,
    [nextPath, "dev", "--hostname", "127.0.0.1", "--port", "3000", ...args],
    { cwd: ROOT, env: childEnv, stdio: "inherit", windowsHide: true },
  );

  const forwardSignal = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.once("SIGINT", forwardSignal);
  process.once("SIGTERM", forwardSignal);

  const exitCode = await new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
  process.exitCode = Number(exitCode);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startReadOnlyDevelopment().catch((error) => {
    const message = error instanceof Error && error.message.startsWith("HOLD:")
      ? error.message
      : "HOLD: configuração segura de desenvolvimento não pôde ser validada.";
    console.error(message);
    process.exitCode = 1;
  });
}
