import "server-only";

import { createHash } from "node:crypto";

import { CANCELLED_STATUS } from "@/lib/project-stage";
import type { PaymentOrder } from "./payment-orders";
import { MARKETPLACE_CART_SERVICE_ID } from "./services";
import { isTestProviderOrder } from "./status";
import { getSupabaseAdminClient } from "./supabase-admin";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CART_ITEMS = 50;
const NOTIFICATION_NAMESPACE = "a78ebc06-44df-5b87-a463-b62d36f9e63c";

export type MarketplaceCartLine = {
  templateId: string;
  devId: string | null;
  name: string;
  amountInCents: number;
};

export type MarketplaceCart = {
  amountInCents: number;
  lines: MarketplaceCartLine[];
};

export class MarketplaceCartError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = "MarketplaceCartError";
  }
}

/** Lista de IDs de anúncios enviada pelo navegador: só UUIDs, sem duplicatas. */
export function parseCartItems(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > MAX_CART_ITEMS) {
    return null;
  }
  const ids = value.map((item) =>
    typeof item === "string" && UUID_PATTERN.test(item) ? item.toLowerCase() : null,
  );
  if (ids.some((id) => id === null)) return null;
  const unique = new Set(ids as string[]);
  if (unique.size !== ids.length) return null;
  return [...unique].sort();
}

function priceToCents(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const cents = Math.round(Number(value) * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/**
 * Recalcula o carrinho pelo catálogo, nunca pelo valor enviado pelo navegador.
 * Recusa anúncios fora do ar, sem preço, do próprio comprador ou já comprados.
 */
export async function resolveMarketplaceCart(
  userId: string,
  templateIds: string[],
): Promise<MarketplaceCart> {
  const supabase = getSupabaseAdminClient();
  const [templates, purchases] = await Promise.all([
    supabase
      .from("marketplace_templates")
      .select("id,name,price,dev_id,status")
      .in("id", templateIds),
    supabase
      .from("marketplace_purchases")
      .select("template_id")
      .eq("buyer_id", userId)
      .eq("status", "completed")
      .in("template_id", templateIds),
  ]);

  if (templates.error || purchases.error) {
    throw new MarketplaceCartError("Não foi possível conferir o carrinho. Tente novamente.", 503);
  }

  const rows = new Map(
    (templates.data ?? []).map((row) => [String(row.id).toLowerCase(), row]),
  );
  if ((purchases.data ?? []).length) {
    throw new MarketplaceCartError("Você já comprou um dos sites do carrinho. Remova-o para continuar.", 409);
  }

  const lines = templateIds.map((id) => {
    const row = rows.get(id);
    if (!row || row.status !== "approved") {
      throw new MarketplaceCartError("Um site do carrinho não está mais disponível.", 409);
    }
    if (row.dev_id && row.dev_id === userId) {
      throw new MarketplaceCartError("Você não pode comprar um site que você mesmo publicou.", 403);
    }
    const amountInCents = priceToCents(row.price);
    if (amountInCents === null) {
      throw new MarketplaceCartError(`O site “${row.name}” está sem preço válido.`, 409);
    }
    const name = typeof row.name === "string" && row.name.trim()
      ? row.name.trim().slice(0, 300)
      : "Site do marketplace";
    return {
      templateId: id,
      devId: typeof row.dev_id === "string" ? row.dev_id : null,
      name,
      amountInCents,
    };
  });

  return {
    amountInCents: lines.reduce((total, line) => total + line.amountInCents, 0),
    lines,
  };
}

/**
 * Grava os itens do pedido uma única vez. Se o pedido já tinha itens, eles
 * precisam ser exatamente os mesmos; caso contrário a sessão é conflitante.
 */
export async function savePaymentOrderItems(
  paymentOrderId: string,
  cart: MarketplaceCart,
): Promise<boolean> {
  const supabase = getSupabaseAdminClient();
  const { error } = await supabase.from("payment_order_items").upsert(
    cart.lines.map((line) => ({
      payment_order_id: paymentOrderId,
      template_id: line.templateId,
      dev_id: line.devId,
      name: line.name,
      amount_cents: line.amountInCents,
    })),
    { onConflict: "payment_order_id,template_id", ignoreDuplicates: true },
  );
  if (error) {
    throw new MarketplaceCartError("Não foi possível registrar os itens do pedido.", 503);
  }

  const stored = await loadPaymentOrderItems(paymentOrderId);
  if (stored.length !== cart.lines.length) return false;
  const expected = new Map(cart.lines.map((line) => [line.templateId, line.amountInCents]));
  return stored.every((item) => expected.get(item.templateId) === item.amountInCents);
}

async function loadPaymentOrderItems(paymentOrderId: string): Promise<MarketplaceCartLine[]> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_order_items")
    .select("template_id,dev_id,name,amount_cents")
    .eq("payment_order_id", paymentOrderId);
  if (error) throw new MarketplaceCartError("Não foi possível ler os itens do pedido.", 503);
  return (data ?? [])
    .filter((row) => typeof row.template_id === "string")
    .map((row) => ({
      templateId: String(row.template_id).toLowerCase(),
      devId: typeof row.dev_id === "string" ? row.dev_id : null,
      name: String(row.name),
      amountInCents: Number(row.amount_cents),
    }));
}

function platformFeeRate(): number {
  const raw = Number(process.env.MARKETPLACE_PLATFORM_FEE_PERCENT ?? "12");
  return Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw / 100 : 0.12;
}

function verifiedFeeRate(): number {
  const raw = Number(process.env.MARKETPLACE_VERIFIED_FEE_PERCENT ?? "8");
  return Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw / 100 : 0.08;
}

function deterministicUuid(namespaceHex: string, key: string, version: 5 | 8): string {
  const digest = createHash("sha1")
    .update(Buffer.concat([Buffer.from(namespaceHex.replaceAll("-", ""), "hex"), Buffer.from(key, "utf8")]))
    .digest();
  digest[6] = (digest[6] & 0x0f) | (version << 4);
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Libera a compra de um pedido aprovado: registro em marketplace_purchases,
 * projeto em "Minhas compras" e notificação. Idempotente: webhook, consulta
 * de status e resposta do cartão podem chamar ao mesmo tempo.
 */
export async function fulfillMarketplaceCartOrder(order: PaymentOrder): Promise<void> {
  if (order.serviceId !== MARKETPLACE_CART_SERVICE_ID || order.status !== "approved") return;
  // Pedido de teste do Mercado Pago não movimenta dinheiro: nunca libera site nem gera saldo.
  if (isTestProviderOrder(order.providerOrderId)) return;

  const supabase = getSupabaseAdminClient();
  const { data: state, error: stateError } = await supabase
    .from("payment_orders")
    .select("fulfilled_at")
    .eq("id", order.id)
    .maybeSingle();
  if (stateError) throw new MarketplaceCartError("Não foi possível conferir a entrega do pedido.", 503);
  if (state?.fulfilled_at) return;

  const items = await loadPaymentOrderItems(order.id);
  if (!items.length) {
    console.error(JSON.stringify({ route: "marketplace-cart", stage: "approved_order_without_items", order_id: order.id }));
    return;
  }

  const feeRate = platformFeeRate();
  const sellerIds = [...new Set(items.map((item) => item.devId).filter((id): id is string => Boolean(id)))];
  const sellers = new Map<string, { verified: boolean; team: boolean }>();
  if (sellerIds.length) {
    const { data: sellerRows, error: sellerError } = await supabase.from("profiles").select("id,verified,team_member").in("id", sellerIds);
    if (sellerError) throw new MarketplaceCartError("Não foi possível conferir os vendedores do pedido.", 503);
    for (const row of sellerRows ?? []) sellers.set(String(row.id), { verified: row.verified === true, team: row.team_member === true });
  }
  const purchases = items.map((item) => {
    const seller = item.devId ? sellers.get(item.devId) : undefined;
    // Equipe Susanoo (ou site sem desenvolvedor): a Susanoo fica com 100%.
    // Verificado: taxa de 8%. Demais desenvolvedores: taxa padrão (12%).
    const rate = seller?.verified ? verifiedFeeRate() : feeRate;
    const fee = !item.devId || seller?.team ? item.amountInCents : Math.round(item.amountInCents * rate);
    return {
      payment_order_id: order.id,
      template_id: item.templateId,
      buyer_id: order.userId,
      dev_id: item.devId,
      price_paid: item.amountInCents / 100,
      platform_fee: fee / 100,
      dev_revenue: (item.amountInCents - fee) / 100,
      status: "completed",
    };
  });
  const purchaseResult = await supabase
    .from("marketplace_purchases")
    .upsert(purchases, { onConflict: "payment_order_id,template_id", ignoreDuplicates: true });
  if (purchaseResult.error) {
    throw new MarketplaceCartError("Não foi possível registrar a compra.", 503);
  }

  const projects = items.map((item) => ({
    id: orderProjectId(order.id, item.templateId),
    name: item.name,
    client_id: order.userId,
    developer_id: null,
    // O gatilho assign_template_developer lê "Origem: marketplace_template:<id>."
    description: `Compra no marketplace. Pedido ${order.externalReference}. Origem: marketplace_template:${item.templateId}.`,
    status: "em_desenvolvimento",
    manual_progress: 0,
    show_in_gallery: false,
    timeline_requested: false,
    deploy_status: "idle",
  }));
  const coverResult = await supabase
    .from("marketplace_templates")
    .select("id,cover_images")
    .in("id", items.map((item) => item.templateId));
  const covers = new Map(
    (coverResult.data ?? []).map((row) => [
      String(row.id).toLowerCase(),
      Array.isArray(row.cover_images) && typeof row.cover_images[0] === "string" ? row.cover_images[0] : null,
    ]),
  );
  const projectResult = await supabase.from("projects").upsert(
    projects.map((project, index) => ({ ...project, cover_url: covers.get(items[index]!.templateId) ?? null })),
    { onConflict: "id", ignoreDuplicates: true },
  );
  if (projectResult.error) {
    throw new MarketplaceCartError("Não foi possível criar o projeto da compra.", 503);
  }

  await supabase.from("notifications").upsert(
    items.map((item, index) => ({
      id: deterministicUuid(NOTIFICATION_NAMESPACE, `marketplace-purchase:${order.userId}:${projects[index]!.id}`, 5),
      title: `Compra confirmada: ${item.name.slice(0, 160)}`,
      content: `“${item.name.slice(0, 160)}” está em Minhas Compras. Você já pode ver o projeto e acompanhar o andamento.`,
      type: `marketplace_purchase:${projects[index]!.id}`,
      read: false,
      user_id: order.userId,
    })),
    { onConflict: "id", ignoreDuplicates: true },
  );

  await supabase
    .from("payment_orders")
    .update({ fulfilled_at: new Date().toISOString() })
    .eq("id", order.id)
    .is("fulfilled_at", null);
}

function orderProjectId(orderId: string, templateId: string) {
  return deterministicUuid(NOTIFICATION_NAMESPACE, `marketplace-order-project:${orderId}:${templateId}`, 5);
}

/**
 * Compra estornada: cancela os projetos do pedido e avisa cliente e desenvolvedor.
 * Nada é apagado. Pode rodar de novo sem repetir avisos (webhook reenviado).
 */
export async function cancelRefundedOrderProjects(order: Pick<PaymentOrder, "id">): Promise<void> {
  const supabase = getSupabaseAdminClient();
  const purchases = await supabase
    .from("marketplace_purchases")
    .select("template_id")
    .eq("payment_order_id", order.id)
    .eq("status", "refunded");
  if (purchases.error) throw new MarketplaceCartError("Não foi possível ler a compra estornada.", 503);
  const ids = (purchases.data ?? []).map((row) => orderProjectId(order.id, String(row.template_id)));
  if (!ids.length) return;

  const cancelled = await supabase
    .from("projects")
    .update({ status: CANCELLED_STATUS })
    .in("id", ids)
    .select("id,name,client_id,developer_id");
  if (cancelled.error) throw new MarketplaceCartError("Não foi possível cancelar o projeto da compra.", 503);

  const notices = (cancelled.data ?? []).flatMap((project) => {
    const name = String(project.name ?? "Projeto").slice(0, 160);
    const notice = (userId: string, content: string) => ({
      id: deterministicUuid(NOTIFICATION_NAMESPACE, `project-cancelled:${project.id}:${userId}`, 5),
      title: `Projeto cancelado: ${name}`,
      content,
      type: `project_cancelled:${project.id}`,
      read: false,
      user_id: userId,
    });
    return [
      ...(project.client_id ? [notice(project.client_id, `O pagamento de “${name}” foi estornado e o projeto foi cancelado. As conversas e os arquivos continuam guardados.`)] : []),
      ...(project.developer_id && project.developer_id !== project.client_id
        ? [notice(project.developer_id, `A compra de “${name}” foi estornada. O projeto foi cancelado e a venda saiu do seu saldo. Não é preciso continuar o trabalho.`)]
        : []),
    ];
  });
  if (!notices.length) return;
  const notified = await supabase.from("notifications").upsert(notices, { onConflict: "id", ignoreDuplicates: true });
  if (notified.error) throw new MarketplaceCartError("Não foi possível avisar sobre o cancelamento.", 503);
}

export type CheckoutCharge = {
  description: string;
  catalogAmountInCents: number;
  cart: MarketplaceCart | null;
};

/** Valor a cobrar: serviço fixo usa o preço do catálogo, o carrinho é recalculado. */
export async function resolveCheckoutCharge(
  serviceId: string,
  serviceName: string,
  servicePriceInCents: number,
  cartItems: unknown,
  userId: string,
): Promise<CheckoutCharge> {
  if (serviceId !== MARKETPLACE_CART_SERVICE_ID) {
    if (cartItems !== undefined) throw new MarketplaceCartError("Dados da solicitação inválidos.", 400);
    return { description: serviceName, catalogAmountInCents: servicePriceInCents, cart: null };
  }
  const ids = parseCartItems(cartItems);
  if (!ids) throw new MarketplaceCartError("Carrinho inválido.", 400);
  const cart = await resolveMarketplaceCart(userId, ids);
  const description = cart.lines.length === 1
    ? `Marketplace Susanoo: ${cart.lines[0]!.name}`.slice(0, 250)
    : `Marketplace Susanoo: ${cart.lines.length} sites`;
  return { description, catalogAmountInCents: cart.amountInCents, cart };
}
