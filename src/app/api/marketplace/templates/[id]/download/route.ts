import "server-only";

import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { SCAN_TABLE, deliveryFingerprint, isMissingScanTable } from "@/lib/security-scan/scan-server";

export const runtime = "nodejs";

const DELIVERY_BUCKET = "marketplace-deliveries";
const SIGNED_URL_TTL_SECONDS = 60;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function safeDownloadName(value: unknown) {
  const slug = typeof value === "string"
    ? value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80)
    : "";
  return `${slug || "template"}.zip`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const token = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || token.length > 8192) return json({ error: "Entre na sua conta para baixar este arquivo." }, 401);

  const { id: templateId } = await context.params;
  if (!isValidUUID(templateId)) return json({ error: "Template não encontrado." }, 404);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return json({ error: "O serviço de download está indisponível." }, 503);

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  const user = authData.user;
  if (authError || !user || user.is_anonymous) return json({ error: "Sua sessão expirou. Entre novamente para continuar." }, 401);

  try {
    // A compra é consultada com o JWT do comprador, preservando as regras de leitura da tabela.
    const { data: purchase, error: purchaseError } = await userClient
      .from("marketplace_purchases")
      .select("template_id,dev_id,status")
      .eq("buyer_id", user.id)
      .eq("template_id", templateId)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (purchaseError) return json({ error: "Não foi possível confirmar a compra agora." }, 503);
    if (!purchase) return json({ error: "Este arquivo não está disponível para esta conta." }, 404);

    // zip_url não é público; o service client só lê o caminho depois da autorização da compra.
    const service = getAdminServiceClient();
    const { data: template, error: templateError } = await service
      .from("marketplace_templates")
      .select("id,dev_id,name,delivery_type,zip_url")
      .eq("id", templateId)
      .maybeSingle();

    if (templateError) return json({ error: "Não foi possível localizar o arquivo de entrega." }, 503);
    if (!template || template.delivery_type !== "zip" || typeof template.zip_url !== "string") {
      return json({ error: "Este template não possui um arquivo ZIP disponível." }, 404);
    }

    const pathMatch = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.zip$/i.exec(template.zip_url);
    const sellerId = pathMatch?.[1];
    const fileId = pathMatch?.[2];
    if (
      !pathMatch
      || typeof sellerId !== "string"
      || typeof fileId !== "string"
      || !isValidUUID(sellerId)
      || !isValidUUID(fileId)
      || sellerId.toLowerCase() !== template.dev_id?.toLowerCase()
      || template.dev_id?.toLowerCase() !== purchase.dev_id?.toLowerCase()
    ) {
      return json({ error: "O arquivo de entrega não está configurado corretamente." }, 503);
    }

    // Entrega só o arquivo que foi verificado. Sites anteriores ao scanner não têm registro e seguem normais.
    const { data: scan, error: scanError } = await service.from(SCAN_TABLE).select("file_fingerprint").eq("template_id", templateId).maybeSingle();
    if (scanError && !isMissingScanTable(scanError)) return json({ error: "Não foi possível conferir o arquivo agora." }, 503);
    if (scan?.file_fingerprint && scan.file_fingerprint !== await deliveryFingerprint(service, template.zip_url)) {
      console.error(JSON.stringify({ route: "marketplace-download", stage: "file_changed_after_scan", template_id: templateId }));
      return json({ error: "Este arquivo mudou depois da nossa verificação de segurança. Fale com a equipe da Susanoo pelo chat." }, 409);
    }

    // A assinatura usa o JWT do comprador. O Storage aplica as policies RLS do bucket.
    const { data: signed, error: signError } = await userClient.storage
      .from(DELIVERY_BUCKET)
      .createSignedUrl(template.zip_url, SIGNED_URL_TTL_SECONDS, { download: safeDownloadName(template.name) });

    if (signError || !signed?.signedUrl) {
      return json({ error: "A autorização do download ainda não está ativa. Aplique a regra de acesso do bucket e tente novamente." }, 503);
    }

    return json({
      url: signed.signedUrl,
      expires_at: new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
    });
  } catch {
    return json({ error: "Não foi possível preparar o download agora." }, 503);
  }
}
