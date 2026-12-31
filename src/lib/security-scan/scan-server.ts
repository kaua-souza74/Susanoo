import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchPublicUrl } from "@/lib/safe-fetch";
import { advisoryFindings, headerFindings, isExposedFile, lockedPackages, readZip, scanFiles, verdictOf, type Advisory, type Finding } from "./rules";

export const DELIVERY_BUCKET = "marketplace-deliveries";
export const SCAN_TABLE = "template_security_scans";
export const SCAN_COLUMNS = "template_id,status,verdict,findings,notes,file_fingerprint,started_at,finished_at,override_reason";
const MAX_ZIP_BYTES = 100 * 1024 * 1024;
const STALE_MS = 3 * 60_000;

export type SecurityScan = {
  template_id: string; status: "running" | "done" | "failed"; verdict: string | null; findings: Finding[]; notes: string[];
  file_fingerprint: string | null; started_at: string; finished_at: string | null; override_reason: string | null;
};
type Target = { id: string; delivery_type: string | null; zip_url: string | null; github_url: string | null; demo_url: string | null };

/** A tabela ainda não existe neste ambiente (migração pendente). */
export const isMissingScanTable = (error: { code?: string } | null) => error?.code === "42P01" || error?.code === "PGRST205";
export const isStaleScan = (scan: Pick<SecurityScan, "status" | "started_at">) => scan.status === "running" && Date.now() - Date.parse(scan.started_at) > STALE_MS;

/** Muda sempre que o arquivo é trocado, mesmo que o caminho seja igual. */
export async function deliveryFingerprint(service: SupabaseClient, path: string): Promise<string | null> {
  const { data, error } = await service.storage.from(DELIVERY_BUCKET).info(path);
  return error || !data ? null : [data.id, data.version, data.etag, data.size].join("|");
}

async function readBody(response: Response, maxBytes: number): Promise<Uint8Array | null> {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return new Uint8Array(Buffer.concat(chunks));
}

async function loadCode(service: SupabaseClient, target: Target): Promise<{ bytes: Uint8Array | null; fingerprint: string | null; note?: string }> {
  if (target.delivery_type === "zip" && target.zip_url) {
    const fingerprint = await deliveryFingerprint(service, target.zip_url);
    const { data } = await service.storage.from(DELIVERY_BUCKET).download(target.zip_url);
    if (!data || !fingerprint || data.size > MAX_ZIP_BYTES) return { bytes: null, fingerprint, note: "Não conseguimos abrir o arquivo .zip enviado." };
    return { bytes: new Uint8Array(await data.arrayBuffer()), fingerprint };
  }
  const repo = /^https:\/\/(?:www\.)?github\.com\/([\w.-]{1,100})\/([\w.-]{1,100}?)(?:\.git)?\/?$/i.exec(target.github_url?.trim() ?? "");
  if (!repo) return { bytes: null, fingerprint: null, note: "O link do código não é de um repositório do GitHub." };
  const response = await fetchPublicUrl(`https://codeload.github.com/${repo[1]}/${repo[2]}/zip/HEAD`, { signal: AbortSignal.timeout(25_000) }).catch(() => null);
  const bytes = response?.ok ? await readBody(response, MAX_ZIP_BYTES).catch(() => null) : null;
  return bytes ? { bytes, fingerprint: null } : { bytes: null, fingerprint: null, note: "O repositório do GitHub é privado, não existe ou é grande demais. O código não foi verificado." };
}

async function checkPackages(packages: Record<string, string[]>): Promise<Finding[] | null> {
  if (!Object.keys(packages).length) return [];
  try {
    // Mesma consulta pública do `npm audit`: envia só nomes e versões das bibliotecas.
    const response = await fetch("https://registry.npmjs.org/-/npm/v1/security/advisories/bulk", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(packages), signal: AbortSignal.timeout(15_000), cache: "no-store",
    });
    return response.ok ? advisoryFindings(await response.json() as Record<string, Advisory[]>, packages) : null;
  } catch { return null; }
}

async function checkDemo(demoUrl: string): Promise<{ findings: Finding[] }> {
  let url: URL;
  try { url = new URL(demoUrl); } catch { return { findings: [{ rule: "demo-link", severity: "warning", title: "O link de demonstração é inválido" }] }; }
  if (url.protocol !== "https:") return { findings: [{ rule: "demo-https", severity: "warning", title: "A demonstração não usa HTTPS", where: url.host }] };
  const get = (target: URL) => fetchPublicUrl(target, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
  try {
    const page = await get(url);
    const body = await readBody(page, 1024 * 1024);
    if (!page.ok) return { findings: [{ rule: "demo-down", severity: "warning", title: "A demonstração não abriu", where: url.host, detail: `O site respondeu com o código ${page.status}.` }] };
    const findings = headerFindings(page.headers);
    if (body) findings.push(...scanFiles([{ path: "demonstração", text: new TextDecoder().decode(body) }]));
    await Promise.all(["/.env", "/.git/HEAD"].map(async (path) => {
      const response = await get(new URL(path, url.origin)).catch(() => null);
      const text = response?.ok ? await readBody(response, 64 * 1024).catch(() => null) : null;
      if (text && isExposedFile(path, new TextDecoder().decode(text))) findings.push({ rule: "exposed-file", severity: "critical", title: "Arquivo interno aberto para qualquer pessoa na demonstração", where: `${url.host}${path}` });
    }));
    return { findings };
  } catch {
    return { findings: [{ rule: "demo-down", severity: "warning", title: "A demonstração não abriu", where: url.host }] };
  }
}

/**
 * Verifica um site e grava o resultado. `force` refaz; sem ele, só roda se nunca rodou.
 * Devolve `false` quando já existe uma verificação e nada foi feito.
 */
export async function runSecurityScan(service: SupabaseClient, templateId: string, { force = false } = {}): Promise<boolean> {
  const startedAt = new Date().toISOString();
  const fresh = { template_id: templateId, status: "running", verdict: null, findings: [], notes: [], file_fingerprint: null, started_at: startedAt, finished_at: null, override_reason: null, overridden_by: null, overridden_at: null };
  const { data: claimed, error: claimError } = await service.from(SCAN_TABLE).upsert(fresh, { onConflict: "template_id", ignoreDuplicates: !force }).select("template_id");
  if (claimError) throw claimError;
  if (!claimed?.length) return false;
  // Só grava se nenhuma verificação mais nova começou depois desta.
  const finish = async (values: Record<string, unknown>) => {
    const { error } = await service.from(SCAN_TABLE).update({ ...values, finished_at: new Date().toISOString() }).eq("template_id", templateId).eq("started_at", startedAt);
    if (error) throw error;
  };

  try {
    const { data: target, error } = await service.from("marketplace_templates").select("id,delivery_type,zip_url,github_url,demo_url").eq("id", templateId).single<Target>();
    if (error) throw error;
    const notes: string[] = [];
    const findings: Finding[] = [];
    const [code, demo] = await Promise.all([loadCode(service, target), target.demo_url ? checkDemo(target.demo_url) : null]);

    let codeRead = false;
    if (code.bytes) {
      const zip = readZip(code.bytes);
      findings.push(...zip.findings);
      if (zip.error) notes.push(zip.error);
      else {
        codeRead = true;
        findings.push(...scanFiles(zip.files));
        // Um arquivo grande pode esconder algo: não deixa o resultado sair como limpo.
        if (zip.skipped) findings.push({ rule: "unread-files", severity: "warning", title: `${zip.skipped} arquivo(s) não puderam ser lidos`, detail: "São grandes demais ou não são texto. Vale conferir à mão." });
        const packages = lockedPackages(zip.files);
        if (packages === null) notes.push("Sem um package-lock.json válido, não deu para conferir as bibliotecas.");
        else if (packages) {
          const result = await checkPackages(packages);
          if (result) findings.push(...result); else notes.push("A consulta de bibliotecas não respondeu. Verifique de novo mais tarde.");
        }
      }
    } else if (code.note) notes.push(code.note);
    if (demo) findings.push(...demo.findings); else notes.push("Sem link de demonstração para conferir.");

    const order = { critical: 0, warning: 1, info: 2 };
    findings.sort((a, b) => order[a.severity] - order[b.severity]);
    await finish({ status: "done", verdict: verdictOf(findings, codeRead), findings: findings.slice(0, 100), notes, file_fingerprint: code.fingerprint });
  } catch (error) {
    console.error(JSON.stringify({ route: "security-scan", stage: "scan_failed", template_id: templateId, error: error instanceof Error ? error.name : "unknown" }));
    await finish({ status: "failed" }).catch(() => undefined);
  }
  return true;
}
