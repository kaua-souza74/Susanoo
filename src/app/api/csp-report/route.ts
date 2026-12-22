import { getSupabaseAdminClient } from "@/lib/mercadopago/supabase-admin";

const MAX_BYTES = 8_192;

/** Recebe do navegador o que a política em teste (Report-Only) bloquearia, para ajustá-la antes de valer. */
export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw && raw.length <= MAX_BYTES) {
    try {
      const report = (JSON.parse(raw) as { "csp-report"?: Record<string, unknown> })["csp-report"];
      if (report) {
        const entry = {
          directive: clean(report["effective-directive"] ?? report["violated-directive"]) ?? "desconhecida",
          blocked: origin(report["blocked-uri"]) ?? "desconhecido",
          page: path(report["document-uri"]) ?? "/",
        };
        console.warn(JSON.stringify({ stage: "csp_report", ...entry }));
        // Guardado por 30 dias para decidir quando a política pode bloquear. Falha aqui não afeta o navegador.
        await getSupabaseAdminClient().rpc("record_csp_report", { p_directive: entry.directive, p_blocked: entry.blocked, p_page: entry.page })
          .then(({ error }) => { if (error) console.error(JSON.stringify({ stage: "csp_report_store", code: error.code })); }, () => undefined);
      }
    } catch { /* Relatório malformado: ignorado. */ }
  }
  return new Response(null, { status: 204 });
}

const clean = (value: unknown) => typeof value === "string" ? value.replace(/[^\w\-:/. ]/g, "").slice(0, 200) : null;

// Só origem e caminho: consultas podem carregar dados da pessoa.
function origin(value: unknown) {
  try { return new URL(String(value)).origin; } catch { return clean(value); }
}
function path(value: unknown) {
  try { return clean(new URL(String(value)).pathname); } catch { return null; }
}
