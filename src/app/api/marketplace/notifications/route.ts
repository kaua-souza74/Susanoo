import "server-only";

import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { NextRequest, NextResponse, after } from "next/server";
import { ADMIN_NOTIFICATION_RECIPIENT_ID } from "@/lib/admin/notification-recipient";
import { getAdminServiceClient, isValidUUID } from "@/lib/admin/server";
import { isSameOriginRequest } from "@/lib/request-origin";
import { runSecurityScan } from "@/lib/security-scan/scan-server";

export const runtime = "nodejs";
// A verificação de segurança roda depois da resposta, dentro deste limite.
export const maxDuration = 60;

const NOTIFICATION_NAMESPACE = "4f74a846-6b5a-4cd8-a688-fc7d7bb4f5aa";

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function deterministicNotificationId(eventKey: string) {
  const namespace = Buffer.from(NOTIFICATION_NAMESPACE.replaceAll("-", ""), "hex");
  const digest = createHash("sha1").update(Buffer.concat([namespace, Buffer.from(eventKey, "utf8")])).digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return json({ error: "Origem não autorizada" }, 403);

  const token = /^Bearer[ \t]+([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token || token.length > 8192) return json({ error: "Sessão ausente ou inválida" }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Payload JSON inválido" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Payload inválido" }, 400);

  const payload = body as Record<string, unknown>;
  const event = payload.event;
  const templateId = payload.templateId;
  if (Object.keys(payload).some((key) => !["event", "templateId"].includes(key))) return json({ error: "Campo não permitido" }, 400);
  if (event !== "seller_access_request" && event !== "template_submission") return json({ error: "Tipo de aviso inválido" }, 400);
  if ((event === "template_submission" && (typeof templateId !== "string" || !isValidUUID(templateId)))
    || (event === "seller_access_request" && templateId !== undefined)) return json({ error: "Solicitação inválida" }, 400);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) return json({ error: "Autenticação indisponível" }, 503);

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || !authData.user) return json({ error: "Sessão expirada" }, 401);

  try {
    const service = getAdminServiceClient();
    let eventKey: string;
    let title: string;
    let content: string;

    const { data: profile } = await service.from("profiles").select("name").eq("id", authData.user.id).maybeSingle();
    const developerName = typeof profile?.name === "string" && profile.name.trim()
      ? profile.name.trim().slice(0, 100)
      : "Um desenvolvedor";

    if (event === "seller_access_request") {
      const { data: accessRequest, error } = await service.from("marketplace_seller_requests")
        .select("user_id,status,requested_at").eq("user_id", authData.user.id).eq("status", "pending").maybeSingle();
      if (error) return json({ error: "Não foi possível confirmar o pedido" }, 503);
      if (!accessRequest) return json({ error: "Pedido pendente não encontrado" }, 404);

      eventKey = `seller-access:${accessRequest.user_id}:${accessRequest.requested_at}`;
      title = "Novo pedido para publicar no Marketplace";
      content = `${developerName} solicitou autorização para enviar sites ao Marketplace.`;
    } else {
      const { data: template, error } = await service.from("marketplace_templates")
        .select("id,dev_id,name,status").eq("id", templateId as string).eq("dev_id", authData.user.id).eq("status", "pending").maybeSingle();
      if (error) return json({ error: "Não foi possível confirmar o envio do site" }, 503);
      if (!template) return json({ error: "Site pendente não encontrado para esta conta" }, 404);

      // Roda uma vez por envio: repetir o aviso não repete a verificação.
      after(() => runSecurityScan(service, template.id).catch((scanError) => {
        console.error(JSON.stringify({ route: "marketplace-notifications", stage: "scan_not_started", code: scanError?.code ?? "unknown" }));
      }));

      const siteName = typeof template.name === "string" && template.name.trim() ? template.name.trim().slice(0, 160) : "Site sem título";
      eventKey = `template-submission:${template.id}`;
      title = "Novo site enviado para análise";
      content = `“${siteName}” foi enviado por ${developerName} e aguarda aprovação no Marketplace.`;
    }

    const notificationId = deterministicNotificationId(`${eventKey}:${ADMIN_NOTIFICATION_RECIPIENT_ID}`);
    const { error: insertError } = await service.from("notifications").insert({
      id: notificationId,
      title,
      content,
      type: "marketplace_submission",
      read: false,
      user_id: ADMIN_NOTIFICATION_RECIPIENT_ID,
    });

    if (insertError?.code === "23505") return json({ notified: true, alreadyNotified: true });
    if (insertError) return json({ error: "Não foi possível avisar a equipe" }, 503);
    return json({ notified: true }, 201);
  } catch {
    return json({ error: "Não foi possível avisar a equipe" }, 503);
  }
}
