const MAX_BYTES = 8_192;

/** Recebe do navegador o que a política em teste (Report-Only) bloquearia, para ajustá-la antes de valer. */
export async function POST(request: Request) {
  const raw = await request.text().catch(() => "");
  if (raw && raw.length <= MAX_BYTES) {
    try {
      const report = (JSON.parse(raw) as { "csp-report"?: Record<string, unknown> })["csp-report"];
      if (report) {
        console.warn(JSON.stringify({
          stage: "csp_report",
          directive: clean(report["effective-directive"] ?? report["violated-directive"]),
          blocked: origin(report["blocked-uri"]),
          page: path(report["document-uri"]),
        }));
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
