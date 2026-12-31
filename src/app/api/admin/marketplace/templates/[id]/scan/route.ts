import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { SCAN_COLUMNS, SCAN_TABLE, isMissingScanTable, isStaleScan, runSecurityScan, type SecurityScan } from "@/lib/security-scan/scan-server";

export const runtime = "nodejs";
export const maxDuration = 60;

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store, max-age=0" } });

/** Verifica (de novo) um site que está na fila de aprovação. */
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) return json({ error: "Origem inválida" }, 403);
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? json({ error: "Acesso negado" }, 403);
  const { id } = await context.params;
  if (!isValidUUID(id)) return json({ error: "Template inválido" }, 400);

  try {
    const service = getAdminServiceClient();
    const { data: template, error } = await service.from("marketplace_templates").select("id,status").eq("id", id).maybeSingle();
    if (error) return json({ error: "Não foi possível carregar o site" }, 503);
    if (!template) return json({ error: "Template não encontrado" }, 404);
    if (template.status !== "pending") return json({ error: "Template não está pendente" }, 409);

    const { data: current, error: currentError } = await service.from(SCAN_TABLE).select("status,started_at").eq("template_id", id).maybeSingle<Pick<SecurityScan, "status" | "started_at">>();
    if (currentError) return json({ error: isMissingScanTable(currentError) ? "A verificação de segurança ainda não foi ativada no banco." : "Não foi possível iniciar a verificação" }, 503);
    if (current?.status === "running" && !isStaleScan(current)) return json({ error: "A verificação já está em andamento." }, 409);

    await runSecurityScan(service, id, { force: true });
    const { data: scan, error: scanError } = await service.from(SCAN_TABLE).select(SCAN_COLUMNS).eq("template_id", id).single();
    if (scanError) return json({ error: "A verificação terminou, mas o resultado não carregou." }, 503);
    return json({ scan });
  } catch {
    return json({ error: "Não foi possível verificar o site agora" }, 500);
  }
}
