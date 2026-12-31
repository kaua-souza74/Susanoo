import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { MIN_SITE_PRICE } from "@/lib/commerce/catalog-contract.mjs";
import { SCAN_TABLE, deliveryFingerprint, isMissingScanTable } from "@/lib/security-scan/scan-server";

const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origem inválida" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });

  const { id } = await context.params;
  if (!isValidUUID(id)) return NextResponse.json({ error: "Template inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });

  let body: unknown;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Corpo inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }
  if (!body || typeof body !== "object" || !("status" in body) || (body.status !== "approved" && body.status !== "rejected") || Object.keys(body).some((key) => key !== "status" && key !== "overrideReason")) {
    return NextResponse.json({ error: "Status de moderação inválido" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }

  const overrideReason = "overrideReason" in body && typeof body.overrideReason === "string" ? body.overrideReason.trim() : "";
  if (overrideReason && (overrideReason.length < 10 || overrideReason.length > 500)) {
    return NextResponse.json({ error: "Explique o motivo com 10 a 500 caracteres" }, { status: 400, headers: PRIVATE_RESPONSE_HEADERS });
  }

  try {
    const supabase = getAdminServiceClient();
    const { data: template, error: readError } = await supabase
      .from("marketplace_templates")
      .select("id,status,price,delivery_type,zip_url")
      .eq("id", id)
      .maybeSingle();
    if (readError) return NextResponse.json({ error: "Não foi possível validar o template" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    if (!template) return NextResponse.json({ error: "Template não encontrado" }, { status: 404, headers: PRIVATE_RESPONSE_HEADERS });
    if (template.status !== "pending") return NextResponse.json({ error: "Template não está pendente" }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
    // O formulário já exige o mínimo; aqui vale também para quem envia direto pela API.
    if (body.status === "approved" && template.price !== null && !(Number(template.price) >= MIN_SITE_PRICE)) {
      return NextResponse.json({ error: "O preço está abaixo do mínimo de R$ 49,99. Recuse e peça para o desenvolvedor ajustar." }, { status: 422, headers: PRIVATE_RESPONSE_HEADERS });
    }

    if (body.status === "approved") {
      const { data: scan, error: scanError } = await supabase.from(SCAN_TABLE).select("status,verdict,file_fingerprint").eq("template_id", id).maybeSingle();
      if (scanError) return NextResponse.json({ error: isMissingScanTable(scanError) ? "A verificação de segurança ainda não foi ativada no banco." : "Não foi possível conferir a verificação de segurança" }, { status: 503, headers: PRIVATE_RESPONSE_HEADERS });
      // O arquivo pode ter sido trocado no mesmo endereço depois da verificação.
      if (scan?.status === "done" && scan.file_fingerprint && scan.file_fingerprint !== await deliveryFingerprint(supabase, template.zip_url ?? "")) {
        return NextResponse.json({ error: "O arquivo mudou depois da verificação. Verifique de novo antes de aprovar." }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
      }
      const cleared = scan?.status === "done" && (scan.verdict === "passed" || scan.verdict === "attention");
      if (!cleared) {
        if (!scan || scan.status === "running") return NextResponse.json({ error: "Verifique a segurança do site antes de aprovar." }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
        if (!overrideReason) return NextResponse.json({ error: "Este site precisa de um motivo escrito para ser aprovado." }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
        const { error: overrideError } = await supabase.from(SCAN_TABLE)
          .update({ override_reason: overrideReason, overridden_by: auth.userId, overridden_at: new Date().toISOString() })
          .eq("template_id", id);
        if (overrideError) return NextResponse.json({ error: "Não foi possível registrar o motivo da aprovação" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
      }
    }

    const { data, error } = await supabase
      .from("marketplace_templates")
      .update({ status: body.status })
      .eq("id", id)
      .eq("status", "pending")
      .select("id,status")
      .maybeSingle();
    if (error) return NextResponse.json({ error: "Não foi possível moderar o template" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    if (!data) return NextResponse.json({ error: "O template mudou durante a moderação" }, { status: 409, headers: PRIVATE_RESPONSE_HEADERS });
    return NextResponse.json({ template: data }, { status: 200, headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}
