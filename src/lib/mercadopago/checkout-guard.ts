import "server-only";

import { MarketplaceCartError } from "./marketplace-cart";
import { extractMercadoPagoOrderSnapshot } from "./order-snapshot";
import {
  findPaymentOrderById,
  syncPaymentOrderFromProvider,
  type PaymentOrder,
} from "./payment-orders";
import { cancelMercadoPagoOrder, getMercadoPagoOrderClient } from "./server";
import { MARKETPLACE_CART_SERVICE_ID } from "./services";
import { getSupabaseAdminClient } from "./supabase-admin";

const UNAVAILABLE = "Não foi possível iniciar o pagamento. Tente novamente.";

/**
 * Última conferência antes de criar uma cobrança nova no Mercado Pago:
 * limite de tentativas da conta e, no marketplace, um pagamento por vez para cada site.
 */
export async function prepareProviderCharge(order: PaymentOrder): Promise<void> {
  const { data: allowed, error } = await getSupabaseAdminClient().rpc("register_payment_attempt", {
    p_user: order.userId,
    p_method: order.paymentMethod,
  });
  if (error) throw new MarketplaceCartError(UNAVAILABLE, 503);
  if (allowed !== true) {
    throw new MarketplaceCartError("Muitas tentativas de pagamento. Aguarde uma hora e tente de novo.", 429);
  }
  if (order.serviceId !== MARKETPLACE_CART_SERVICE_ID) return;

  for (const blockerId of await claim(order.id)) await closeBlockingOrder(blockerId);
  if ((await claim(order.id)).length) {
    throw new MarketplaceCartError("Já existe um pagamento sendo criado para este site. Aguarde 2 minutos e tente de novo.", 409);
  }
}

/** O Mercado Pago recusou a criação (4xx): nada foi cobrado, então o site volta a ficar livre. */
export async function releaseRefusedCharge(order: PaymentOrder, error: unknown): Promise<void> {
  if (order.serviceId !== MARKETPLACE_CART_SERVICE_ID) return;
  const details = (typeof error === "object" && error !== null ? error : {}) as { status?: unknown; statusCode?: unknown };
  const status = Number(details.status ?? details.statusCode);
  // Tempo esgotado e conflito de idempotência não provam que a cobrança deixou de existir.
  if (!(status >= 400 && status < 500) || status === 408 || status === 409) return;
  await getSupabaseAdminClient()
    .from("marketplace_checkout_locks")
    .delete()
    .eq("payment_order_id", order.id);
}

async function claim(orderId: string): Promise<string[]> {
  const { data, error } = await getSupabaseAdminClient().rpc("claim_marketplace_checkout", { p_order: orderId });
  if (error || !Array.isArray(data)) throw new MarketplaceCartError(UNAVAILABLE, 503);
  return data.map(String);
}

/** Outro pedido segura o mesmo site: cancela no Mercado Pago para que só um possa ser pago. */
async function closeBlockingOrder(orderId: string): Promise<void> {
  let blocker = await findPaymentOrderById(orderId);
  if (!blocker) return;
  if (blocker.status === "pending" && blocker.providerOrderId) {
    const id = blocker.providerOrderId;
    const client = getMercadoPagoOrderClient();
    // Se acabou de ser pago, o cancelamento falha e a consulta traz "aprovado".
    await cancelMercadoPagoOrder(id);
    const snapshot = extractMercadoPagoOrderSnapshot(await client.get({ id }));
    if (!snapshot) throw new MarketplaceCartError(UNAVAILABLE, 503);
    blocker = await syncPaymentOrderFromProvider(blocker, snapshot);
  }
  if (blocker.status === "approved") {
    throw new MarketplaceCartError("Você já pagou por um dos sites do carrinho. Veja em Minhas Compras.", 409);
  }
  if (blocker.status === "pending" && blocker.providerOrderId) {
    throw new MarketplaceCartError(
      blocker.paymentMethod === "pix"
        ? "Você já gerou um Pix para este site e não conseguimos cancelá-lo agora. Tente de novo em instantes. Se continuar, aguarde: ele vence sozinho até 30 minutos depois de gerado."
        : "Seu pagamento anterior com cartão para este site ainda está em análise. Aguarde o resultado antes de pagar de novo.",
      409,
    );
  }
}
