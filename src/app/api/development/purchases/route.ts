import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertFunctionalDevelopment, functionalUserClient, developmentFailure, DevelopmentRequestError } from "@/lib/development/server";
import { fulfillDevelopmentPurchase } from "@/lib/commerce/development-fulfillment.mjs";
import { getAdminServiceClient } from "@/lib/admin/server";

export const runtime = "nodejs";

const PURCHASE_NOTIFICATION_NAMESPACE = "a78ebc06-44df-5b87-a463-b62d36f9e63c";

function deterministicNotificationId(eventKey: string) {
  const namespace = Buffer.from(PURCHASE_NOTIFICATION_NAMESPACE.replaceAll("-", ""), "hex");
  const digest = createHash("sha1").update(Buffer.concat([namespace, Buffer.from(eventKey, "utf8")])).digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function createPurchaseNotifications(client: SupabaseClient, userId: string, projectIds: string[]) {
  const { data: projects, error } = await client.from("projects")
    .select("id,name")
    .eq("client_id", userId)
    .in("id", projectIds);
  if (error || !projects?.length) return false;

  const notifications = projects.map((project) => {
    const name = typeof project.name === "string" && project.name.trim() ? project.name.trim().slice(0, 160) : "Seu site";
    return {
      id: deterministicNotificationId(`marketplace-purchase:${userId}:${project.id}`),
      title: `Compra confirmada: ${name}`,
      content: `“${name}” está em Minhas Compras. Você já pode ver o projeto e acompanhar o andamento.`,
      type: `marketplace_purchase:${project.id}`,
      read: false,
      user_id: userId,
    };
  });

  try {
    // Notifications only allow trusted server-side inserts; project ownership
    // was confirmed above using the authenticated buyer's scoped client.
    const { error: notificationError } = await getAdminServiceClient().from("notifications")
      .upsert(notifications, { onConflict: "id", ignoreDuplicates: true });
    return !notificationError;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    assertFunctionalDevelopment(request, true);
    const { client, user } = await functionalUserClient(request);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Object.keys(body).some(key => key !== "items") || !Array.isArray(body.items)) throw new DevelopmentRequestError("Itens da simulação inválidos.", 400);
    if (!body.items.length || body.items.length > 50 || body.items.some((item: unknown) => {
      if (!item || typeof item !== "object" || Object.keys(item).some(key => !["id", "source"].includes(key))) return true;
      const identity = item as Record<string, unknown>;
      return typeof identity.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identity.id) || !["project", "marketplace_template"].includes(String(identity.source));
    })) throw new DevelopmentRequestError("O pedido contém itens ou campos não permitidos.", 400);
    // Desenvolvedores também compram, mas nunca o próprio site.
    const templateIds = body.items.filter((item: { source: string }) => item.source === "marketplace_template").map((item: { id: string }) => item.id);
    if (templateIds.length) {
      const { data: own } = await client.from("marketplace_templates").select("id").in("id", templateIds).eq("dev_id", user.id);
      if (own?.length) throw new DevelopmentRequestError("Você não pode comprar um site que você mesmo publicou.", 403);
    }
    const result = await fulfillDevelopmentPurchase(client, user.id, body.items);
    const purchaseNotificationsCreated = await createPurchaseNotifications(client, user.id, result.projectIds);
    return Response.json({ ...result, purchaseNotificationsCreated, simulated: true, paymentProcessed: false }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return developmentFailure(error); }
}
