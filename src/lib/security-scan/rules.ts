import { crc32, inflateRawSync } from "node:zlib";

// Regras puras: recebem arquivos em memória e devolvem achados. Nunca guardam o segredo encontrado, só o começo dele.

export type Severity = "critical" | "warning" | "info";
export type Finding = { rule: string; severity: Severity; title: string; where?: string; detail?: string };
export type SourceFile = { path: string; text: string };
export type Verdict = "passed" | "attention" | "blocked" | "incomplete";

const MB = 1024 * 1024;
const LIMITS = { entries: 20_000, files: 5_000, fileBytes: 2 * MB, totalBytes: 80 * MB, findingsPerRule: 10 };

const TEXT_FILE = /(?:^|\/)(?:\.env[^/]*|\.npmrc|\.git\/config|dockerfile|procfile)$|\.(?:[cm]?[jt]sx?|json|html?|css|vue|svelte|astro|php|py|rb|go|java|cs|sql|sh|ya?ml|toml|ini|conf|cfg|xml|md|txt|env|pem|key|properties)$/i;
const DANGEROUS_BINARY = /\.(?:exe|scr|msi|vbs|com|pif|hta|jar|apk|dll)$/i;
const SCRIPT_FILE = /\.(?:bat|cmd|ps1)$/i;

/** Tira a pasta raiz única que o GitHub e muitos .zip colocam em volta do projeto. */
function stripRoot(paths: string[]): (path: string) => string {
  const root = paths[0]?.split("/")[0];
  return root && paths.every((path) => path.startsWith(`${root}/`)) ? (path) => path.slice(root.length + 1) : (path) => path;
}

type ZipEntry = { path: string; size: number; read: () => Uint8Array };

/** Índice do .zip. O tamanho e o checksum declarados são conferidos na leitura: um pacote que mente é recusado, não cortado. */
function zipEntries(bytes: Uint8Array): ZipEntry[] {
  const zip = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = zip.length - 22;
  while (end >= 0 && end > zip.length - 65_558 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50) throw new Error("not_a_zip");
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  if (count === 0xffff || at === 0xffffffff) throw new Error("zip64");
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error("bad_index");
    const flags = zip.readUInt16LE(at + 8), method = zip.readUInt16LE(at + 10), crc = zip.readUInt32LE(at + 16);
    const packed = zip.readUInt32LE(at + 20), size = zip.readUInt32LE(at + 24), nameLength = zip.readUInt16LE(at + 28), local = zip.readUInt32LE(at + 42);
    const path = zip.toString("utf8", at + 46, at + 46 + nameLength).replaceAll("\\", "/");
    entries.push({ path, size, read: () => {
      if (flags & 1 || (method !== 0 && method !== 8) || zip.readUInt32LE(local) !== 0x04034b50) throw new Error("unsupported_entry");
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + packed);
      const content = method === 0 ? data : inflateRawSync(data, { maxOutputLength: size + 1 });
      if (content.length !== size || crc32(content) !== crc) throw new Error("size_or_checksum_mismatch");
      return content;
    } });
    at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return entries;
}

export type ZipRead = { files: SourceFile[]; findings: Finding[]; skipped: number; error: string | null };

export function readZip(bytes: Uint8Array): ZipRead {
  const findings: Finding[] = [];
  const files: SourceFile[] = [];
  let total = 0, skipped = 0, vendored = false, git = false;
  const fail = (error: string): ZipRead => ({ files: [], findings, skipped, error });
  try {
    const entries = zipEntries(bytes).filter(({ path }) => !path.endsWith("/"));
    if (!entries.length) return fail("O arquivo .zip está vazio.");
    if (entries.length > LIMITS.entries) return fail("O .zip tem arquivos demais para verificar.");
    const strip = stripRoot(entries.map(({ path }) => path));
    const decoder = new TextDecoder("utf-8");
    for (const { path, size, read } of entries) {
      const where = strip(path).slice(0, 200);
      if (path.startsWith("/") || /^[a-z]:/i.test(path) || path.split("/").includes("..")) {
        findings.push({ rule: "unsafe-path", severity: "critical", title: "Arquivo tenta sair da pasta ao ser extraído", where: path.slice(0, 200) });
        continue;
      }
      if (/(?:^|\/)node_modules\//.test(path)) { vendored = true; continue; }
      if (/(?:^|\/)\.git\//.test(path)) { git = true; if (!/\.git\/config$/.test(path)) continue; }
      if (DANGEROUS_BINARY.test(path)) findings.push({ rule: "executable", severity: "critical", title: "Programa executável dentro do pacote", where });
      else if (SCRIPT_FILE.test(path)) findings.push({ rule: "script", severity: "warning", title: "Script do Windows dentro do pacote", where });
      if (!TEXT_FILE.test(path)) continue;
      if (size > LIMITS.fileBytes || files.length >= LIMITS.files || total + size > LIMITS.totalBytes) { skipped++; continue; }
      total += size;
      const content = read();
      if (content.subarray(0, 1000).includes(0)) { skipped++; continue; }
      files.push({ path: strip(path), text: decoder.decode(content) });
    }
  } catch {
    return fail("O arquivo .zip está corrompido, protegido por senha ou em um formato que não conseguimos ler.");
  }
  if (vendored) findings.push({ rule: "node-modules", severity: "warning", title: "A pasta node_modules veio no pacote", detail: "Ela não foi verificada. O certo é enviar o projeto sem ela." });
  if (git) findings.push({ rule: "git-folder", severity: "warning", title: "A pasta .git veio no pacote", detail: "O histórico pode guardar senhas antigas. O certo é enviar o projeto sem ela." });
  return { files, findings, skipped, error: null };
}

const FAKE = /example|exemplo|your|seu[_-]|suas?[_-]|x{4,}|\*{3,}|1234567|abcdef|placeholder|change.?me|dummy|fake|<|\$\{|\.\.\./i;
const looksFake = (value: string) => FAKE.test(value) || new Set(value).size < 6;
const mask = (value: string) => `${value.slice(0, 4)}…`;

const SECRETS: { rule: string; title: string; pattern: RegExp; severity?: Severity }[] = [
  { rule: "private-key", title: "Chave privada", pattern: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----[\sA-Za-z0-9+/=\\]{100}/g },
  { rule: "mercadopago", title: "Chave secreta do Mercado Pago", pattern: /\bAPP_USR-\d{10,20}-\d{6}-[a-f0-9]{32}-\d{5,12}\b/g },
  { rule: "stripe", title: "Chave secreta do Stripe", pattern: /\b[sr]k_live_[A-Za-z0-9]{20,200}\b/g },
  { rule: "aws", title: "Chave da AWS", pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { rule: "github", title: "Token do GitHub", pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{36,100}|github_pat_[A-Za-z0-9_]{60,120})\b/g },
  { rule: "supabase", title: "Chave secreta do Supabase", pattern: /\bsb_secret_[A-Za-z0-9_-]{20,100}/g },
  { rule: "anthropic", title: "Chave da Anthropic", pattern: /\bsk-ant-[A-Za-z0-9_-]{30,200}/g },
  { rule: "openai", title: "Chave da OpenAI", pattern: /\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{30,250}/g },
  { rule: "sendgrid", title: "Chave do SendGrid", pattern: /\bSG\.[A-Za-z0-9_-]{20,30}\.[A-Za-z0-9_-]{35,50}\b/g },
  { rule: "slack", title: "Token do Slack", pattern: /\bxox[abpr]-[A-Za-z0-9-]{20,200}\b/g },
  { rule: "google", title: "Chave do Google", severity: "warning", pattern: /\bAIza[A-Za-z0-9_-]{35}\b/g },
];
const JWT = /\beyJ[A-Za-z0-9_-]{10,500}\.(eyJ[A-Za-z0-9_-]{10,2000})\.[A-Za-z0-9_-]{20,500}/g;
const DATABASE_URL = /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp):\/\/[^\s:@/'"`]{1,100}:([^\s@'"`/]{4,200})@([^\s/'"`:?]{1,200})/g;
const LOCAL_HOST = /^(?:localhost|127\.|0\.0\.0\.0|db$|postgres$|mysql$|redis$|mongo$|host\.docker)/i;

const MALICIOUS: { rule: string; severity: Severity; title: string; pattern: RegExp }[] = [
  { rule: "hidden-code", severity: "critical", title: "Código escondido que se executa sozinho", pattern: /\beval\s{0,5}\(\s{0,5}(?:atob|base64_decode|gzinflate|str_rot13|Buffer\.from)\s{0,5}\(/g },
  { rule: "web-shell", severity: "critical", title: "Comando do servidor controlado por quem visita o site", pattern: /\b(?:system|shell_exec|passthru|exec|eval)\s{0,5}\(\s{0,5}\$_(?:GET|POST|REQUEST|COOKIE)\b/g },
  { rule: "miner", severity: "critical", title: "Minerador de criptomoeda", pattern: /coinhive(?:\.min)?\.(?:js|com)|CoinHive\.Anonymous|cryptoloot/gi },
  { rule: "packed-code", severity: "warning", title: "Código compactado para dificultar a leitura", pattern: /\beval\s{0,5}\(\s{0,5}function\s{0,5}\(p,\s?a,\s?c,\s?k,\s?e/g },
];

const lineOf = (text: string, index: number) => { let line = 1; for (let i = text.indexOf("\n"); i !== -1 && i < index; i = text.indexOf("\n", i + 1)) line++; return line; };

function envFile({ path, text }: SourceFile): Finding | null {
  const name = path.split("/").pop() ?? "";
  if (!/^\.env/i.test(name) || /example|sample|template|exemplo|modelo/i.test(name)) return null;
  const secret = text.split(/\r?\n/).some((line) => {
    const match = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*["']?([^"'#\s]*)/.exec(line);
    return !!match && !/PUBLIC|PUBLISHABLE|^VITE_|^REACT_APP_/i.test(match[1]) && /SECRET|TOKEN|PASS|PRIVATE|KEY|DATABASE_URL|DSN/i.test(match[1])
      && match[2].length >= 8 && !looksFake(match[2]);
  });
  return secret
    ? { rule: "env-file", severity: "critical", title: "Arquivo .env com senhas ou chaves", where: path }
    : { rule: "env-file", severity: "warning", title: "Arquivo .env dentro do pacote", where: path, detail: "Não achamos senha nele, mas o certo é enviar só um .env.example." };
}

function installScripts({ path, text }: SourceFile): Finding[] {
  if (!/(?:^|\/)package\.json$/.test(path)) return [];
  try {
    const scripts = (JSON.parse(text) as { scripts?: Record<string, unknown> }).scripts ?? {};
    return ["preinstall", "install", "postinstall", "prepare"].flatMap((name) => {
      const command = scripts[name];
      return typeof command === "string" && /\b(?:curl|wget|powershell|Invoke-WebRequest|certutil)\b|node\s+(?:-e|--eval)|base64/i.test(command)
        ? [{ rule: "install-script", severity: "critical" as const, title: "A instalação baixa ou executa código de fora", where: path, detail: `Comando “${name}”.` }]
        : [];
    });
  } catch { return []; }
}

export function scanFiles(files: SourceFile[]): Finding[] {
  const findings: Finding[] = [];
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const add = (finding: Finding) => {
    const key = `${finding.rule}|${finding.where}`;
    const count = counts.get(finding.rule) ?? 0;
    if (seen.has(key) || count >= LIMITS.findingsPerRule) return;
    seen.add(key); counts.set(finding.rule, count + 1); findings.push(finding);
  };
  for (const file of files) {
    const { path, text } = file;
    const at = (index: number) => `${path}:${lineOf(text, index)}`;
    const env = envFile(file);
    if (env) add(env);
    installScripts(file).forEach(add);
    const documentation = /\.(?:md|txt)$/i.test(path);
    for (const { rule, title, pattern, severity = "critical" } of SECRETS) for (const match of text.matchAll(pattern)) {
      if (rule !== "private-key" && looksFake(match[0])) continue;
      add({ rule, severity, title, where: at(match.index), detail: rule === "private-key" ? undefined : `Começa com ${mask(match[0])}` });
    }
    for (const match of text.matchAll(JWT)) {
      try {
        const payload = JSON.parse(atob(match[1].replaceAll("-", "+").replaceAll("_", "/"))) as { role?: string };
        if (payload.role === "service_role") add({ rule: "supabase", severity: "critical", title: "Chave secreta do Supabase (service_role)", where: at(match.index) });
      } catch { /* Não é um JWT de verdade. */ }
    }
    for (const match of text.matchAll(DATABASE_URL)) {
      if (LOCAL_HOST.test(match[2]) || /^(?:password|senha|pass|user|\[)/i.test(match[1]) || FAKE.test(match[1]) || FAKE.test(match[2])) continue;
      add({ rule: "database-url", severity: "critical", title: "Endereço do banco de dados com senha", where: at(match.index) });
    }
    if (!documentation) for (const { rule, severity, title, pattern } of MALICIOUS) for (const match of text.matchAll(pattern)) add({ rule, severity, title, where: at(match.index) });
  }
  return findings;
}

/** Bibliotecas de produção do package-lock.json. `null` quando o projeto usa Node e não trouxe o lock. */
export function lockedPackages(files: SourceFile[]): Record<string, string[]> | null | undefined {
  const locks = files.filter(({ path }) => /(?:^|\/)package-lock\.json$/.test(path));
  if (!locks.length) return files.some(({ path }) => /(?:^|\/)package\.json$/.test(path)) ? null : undefined;
  const found = new Map<string, Set<string>>();
  const add = (name: string, version: unknown) => {
    if (typeof version !== "string" || !/^\d+\.\d+\.\d+[\w.+-]*$/.test(version) || !/^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)) return;
    found.set(name, (found.get(name) ?? new Set()).add(version));
  };
  type Entry = { name?: string; version?: string; dev?: boolean; link?: boolean; dependencies?: Record<string, Entry> };
  const legacy = (entries: Record<string, Entry>, depth = 0) => {
    for (const [name, entry] of Object.entries(entries)) {
      if (!entry || entry.dev) continue;
      add(name, entry.version);
      if (entry.dependencies && depth < 20) legacy(entry.dependencies, depth + 1);
    }
  };
  for (const { text } of locks) {
    try {
      const lock = JSON.parse(text) as { packages?: Record<string, Entry>; dependencies?: Record<string, Entry> };
      if (lock.packages) {
        for (const [path, entry] of Object.entries(lock.packages)) {
          const name = path.includes("node_modules/") ? path.split("node_modules/").pop() : null;
          if (name && entry && !entry.dev && !entry.link) add(entry.name ?? name, entry.version);
        }
      } else if (lock.dependencies) legacy(lock.dependencies);
    } catch { return null; }
  }
  return Object.fromEntries([...found].map(([name, versions]) => [name, [...versions]]));
}

export type Advisory = { title?: string; severity?: string; url?: string };

/** Biblioteca vulnerável pede atenção; só pacote malicioso trava. */
export function advisoryFindings(advisories: Record<string, Advisory[]>, packages: Record<string, string[]>): Finding[] {
  const rank: Record<string, number> = { critical: 3, high: 2, moderate: 1, low: 0 };
  const label = ["baixa", "média", "alta", "crítica"];
  return Object.entries(advisories).flatMap(([name, list]) => {
    if (!Array.isArray(list) || !list.length || !packages[name]) return [];
    const malware = list.some(({ title }) => /\bmalware\b|malicious (?:code|package)/i.test(title ?? ""));
    const worst = Math.max(...list.map(({ severity }) => rank[severity ?? ""] ?? 0));
    return [{ worst: malware ? 4 : worst, finding: {
      rule: malware ? "malicious-package" : "vulnerable-package",
      severity: malware ? "critical" as const : worst >= 2 ? "warning" as const : "info" as const,
      title: malware ? `Biblioteca maliciosa: ${name}` : `Biblioteca com falha conhecida: ${name}`,
      where: `${name}@${packages[name].join(", ")}`.slice(0, 200),
      detail: malware ? undefined : `Gravidade ${label[worst]}. Atualizar costuma resolver.`,
    } }];
  }).sort((a, b) => b.worst - a.worst).slice(0, 30).map(({ finding }) => finding);
}

export function headerFindings(headers: Headers): Finding[] {
  const csp = headers.get("content-security-policy") ?? "";
  const missing = [
    !headers.has("strict-transport-security") && "HTTPS obrigatório",
    !csp && "controle de scripts",
    !headers.has("x-frame-options") && !/frame-ancestors/i.test(csp) && "proteção contra cópia em moldura",
    !headers.has("x-content-type-options") && "proteção de tipo de arquivo",
  ].filter(Boolean);
  return missing.length ? [{ rule: "headers", severity: "info", title: "Proteções extras do navegador desligadas na demonstração", detail: `Faltam: ${missing.join(", ")}.` }] : [];
}

/** Confere o conteúdo, porque muitos sites respondem 200 com a página inicial para qualquer endereço. */
export function isExposedFile(path: string, body: string): boolean {
  if (/<(?:!doctype|html|head|body)\b/i.test(body)) return false;
  return path === "/.git/HEAD" ? /^ref: refs\/heads\//.test(body) || /^[a-f0-9]{40}\s*$/.test(body) : /^\s*[A-Z][A-Z0-9_]{2,}\s*=/m.test(body);
}

export function verdictOf(findings: Finding[], codeRead: boolean): Verdict {
  if (findings.some(({ severity }) => severity === "critical")) return "blocked";
  if (!codeRead) return "incomplete";
  return findings.some(({ severity }) => severity === "warning") ? "attention" : "passed";
}
