import { NextRequest, NextResponse } from "next/server";
import { authorizeAdminRequest, getAdminServiceClient } from "@/lib/admin/server";
import { safeExternalHttpUrl } from "@/lib/external-url";
import { SCAN_COLUMNS, SCAN_TABLE, isStaleScan, type SecurityScan } from "@/lib/security-scan/scan-server";

const PRIVATE_RESPONSE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  const auth = await authorizeAdminRequest(request);
  if (!auth.authorized || auth.response) return auth.response ?? NextResponse.json({ error: "Acesso negado" }, { status: 403, headers: PRIVATE_RESPONSE_HEADERS });

  try {
    const supabase = getAdminServiceClient();
    const { data, error } = await supabase
      .from("marketplace_templates")
      .select("id,dev_id,name,description,category,demo_url,delivery_type,price,created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true });
    if (error) return NextResponse.json({ error: "Não foi possível carregar a fila" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
    // Sem o resultado da verificação a fila ainda abre; a aprovação é que exige o resultado.
    const scans = new Map<string, SecurityScan>();
    if (data?.length) {
      const { data: rows } = await supabase.from(SCAN_TABLE).select(SCAN_COLUMNS).in("template_id", data.map(({ id }) => id)).returns<SecurityScan[]>();
      for (const scan of rows ?? []) scans.set(scan.template_id, isStaleScan(scan) ? { ...scan, status: "failed" } : scan);
    }
    const templates = (data ?? []).map(template => ({
      ...template,
      scan: scans.get(template.id) ?? null,
      demo_url: safeExternalHttpUrl(template.demo_url),
    }));
    return NextResponse.json({ templates }, { status: 200, headers: PRIVATE_RESPONSE_HEADERS });
  } catch {
    return NextResponse.json({ error: "Erro interno no servidor" }, { status: 500, headers: PRIVATE_RESPONSE_HEADERS });
  }
}
