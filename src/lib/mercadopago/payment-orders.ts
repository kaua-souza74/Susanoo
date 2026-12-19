import "server-only";

import type { MercadoPagoOrderSnapshot } from "./order-snapshot";
import { isServiceId, type ServiceId } from "./services";
import {
  canApplyPaymentStatus,
  isPaymentInDispute,
  type PaymentStatus,
} from "./status";
import { getSupabaseAdminClient } from "./supabase-admin";
import { cancelRefundedOrderProjects, fulfillMarketplaceCartOrder } from "./marketplace-cart";

export type PaymentOrder = {
  id: string;
  userId: string;
  serviceId: ServiceId;
  amountInCents: number;
  currency: "BRL";
  providerOrderId: string | null;
  externalReference: string;
  checkoutSessionId: string;
  idempotencyKey: string;
  paymentMethod: "pix" | "card";
  status: PaymentStatus;
  providerStatus: string | null;
  statusDetail: string | null;
  approvedAt: string | null;
};

type CreatePaymentOrderInput = {
  userId: string;
  serviceId: ServiceId;
  amountInCents: number;
  checkoutSessionId: string;
  paymentMethod: "pix" | "card";
};

const paymentOrderColumns = [
  "id",
  "user_id",
  "service_id",
  "amount_cents",
  "currency",
  "provider_order_id",
  "external_reference",
  "checkout_session_id",
  "idempotency_key",
  "payment_method",
  "status",
  "provider_status",
  "status_detail",
  "approved_at",
].join(",");

export async function getOrCreatePaymentOrder(
  input: CreatePaymentOrderInput,
): Promise<PaymentOrder> {
  const existing = await findPaymentOrderByCheckoutSession(
    input.userId,
    input.checkoutSessionId,
  );

  if (existing) return existing;

  const supabase = getSupabaseAdminClient();
  const idempotencyKey = crypto.randomUUID();
  const externalReference = `SUS-${crypto.randomUUID()}`;
  const { data, error } = await supabase
    .from("payment_orders")
    .insert({
      user_id: input.userId,
      service_id: input.serviceId,
      amount_cents: input.amountInCents,
      currency: "BRL",
      provider: "mercadopago",
      external_reference: externalReference,
      checkout_session_id: input.checkoutSessionId,
      idempotency_key: idempotencyKey,
      payment_method: input.paymentMethod,
      status: "pending",
    })
    .select(paymentOrderColumns)
    .single();

  if (!error && data) return mapPaymentOrder(data);

  if (error?.code === "23505") {
    const concurrentOrder = await findPaymentOrderByCheckoutSession(
      input.userId,
      input.checkoutSessionId,
    );
    if (concurrentOrder) return concurrentOrder;
  }

  throw new PaymentOrderPersistenceError();
}

export async function findPaymentOrderByCheckoutSession(
  userId: string,
  checkoutSessionId: string,
): Promise<PaymentOrder | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .select(paymentOrderColumns)
    .eq("user_id", userId)
    .eq("checkout_session_id", checkoutSessionId)
    .maybeSingle();

  if (error) throw new PaymentOrderPersistenceError();
  return data ? mapPaymentOrder(data) : null;
}

export async function findPaymentOrderByProviderOrderId(
  providerOrderId: string,
): Promise<PaymentOrder | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .select(paymentOrderColumns)
    .eq("provider_order_id", providerOrderId)
    .maybeSingle();

  if (error) throw new PaymentOrderPersistenceError();
  return data ? mapPaymentOrder(data) : null;
}

export async function findPaymentOrderById(id: string): Promise<PaymentOrder | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .select(paymentOrderColumns)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new PaymentOrderPersistenceError();
  return data ? mapPaymentOrder(data) : null;
}

export async function findPaymentOrderForUser(
  providerOrderId: string,
  userId: string,
): Promise<PaymentOrder | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .select(paymentOrderColumns)
    .eq("provider_order_id", providerOrderId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new PaymentOrderPersistenceError();
  return data ? mapPaymentOrder(data) : null;
}

export async function findPaymentOrderByExternalReference(
  externalReference: string,
): Promise<PaymentOrder | null> {
  const { data, error } = await getSupabaseAdminClient()
    .from("payment_orders")
    .select(paymentOrderColumns)
    .eq("external_reference", externalReference)
    .maybeSingle();

  if (error) throw new PaymentOrderPersistenceError();
  return data ? mapPaymentOrder(data) : null;
}

export async function syncPaymentOrderFromProvider(
  paymentOrder: PaymentOrder,
  snapshot: MercadoPagoOrderSnapshot,
): Promise<PaymentOrder> {
  const synced = await applyProviderSnapshot(paymentOrder, snapshot);
  const inDispute = synced.status === "approved"
    && isPaymentInDispute(snapshot.providerStatus, snapshot.providerStatusDetail);
  if (synced.status === "refunded" || inDispute) {
    // Estorno, chargeback ou contestação: o comprador perde o download e a venda sai do saldo do desenvolvedor.
    await setPurchasesAccess(synced.id, synced.status === "refunded" ? "refunded" : "disputed");
    if (synced.status === "refunded") {
      try {
        await cancelRefundedOrderProjects(synced);
      } catch (error) {
        console.error(JSON.stringify({
          route: "payment-orders",
          stage: "refund_project_cancel_failed",
          order_id: synced.id,
          reason: error instanceof Error ? error.message : "unknown",
        }));
        // Sem 2xx o Mercado Pago reenvia o webhook e o cancelamento é refeito.
        throw new PaymentOrderPersistenceError();
      }
    }
    return synced;
  }
  if (synced.status === "approved") {
    // Contestação resolvida a favor do vendedor: o acesso volta.
    await setPurchasesAccess(synced.id, "completed");
    try {
      await fulfillMarketplaceCartOrder(synced);
    } catch (error) {
      console.error(JSON.stringify({
        route: "payment-orders",
        stage: "fulfillment_failed",
        order_id: synced.id,
        reason: error instanceof Error ? error.message : "unknown",
      }));
      // Sem 2xx o Mercado Pago reenvia o webhook e a entrega é refeita.
      throw new PaymentOrderPersistenceError();
    }
  }
  return synced;
}

async function setPurchasesAccess(paymentOrderId: string, status: "completed" | "disputed" | "refunded") {
  const supabase = getSupabaseAdminClient();
  // refunded é final; completed só volta a partir de disputed.
  const from = status === "completed" ? ["disputed"] : status === "disputed" ? ["completed"] : ["completed", "disputed", "pending"];
  const { error } = await supabase
    .from("marketplace_purchases")
    .update({ status })
    .eq("payment_order_id", paymentOrderId)
    .in("status", from);
  if (error) {
    console.error(JSON.stringify({ route: "payment-orders", stage: "purchase_access_update_failed", order_id: paymentOrderId, status }));
    // Sem 2xx o Mercado Pago reenvia o webhook e a revogação é tentada de novo.
    throw new PaymentOrderPersistenceError();
  }
}

async function applyProviderSnapshot(
  paymentOrder: PaymentOrder,
  snapshot: MercadoPagoOrderSnapshot,
): Promise<PaymentOrder> {
  const supabase = getSupabaseAdminClient();
  let current = paymentOrder;

  for (let attempt = 0; attempt < 3; attempt++) {
    if (
      snapshot.externalReference !== current.externalReference ||
      (current.providerOrderId && current.providerOrderId !== snapshot.providerOrderId)
    ) {
      throw new PaymentOrderMismatchError();
    }

    // Só vira "pago" se o valor e a moeda confirmados pelo Mercado Pago forem os do pedido.
    if (
      snapshot.status === "approved" &&
      (snapshot.amountInCents !== current.amountInCents ||
        (snapshot.currency !== null && snapshot.currency !== current.currency))
    ) {
      console.error(JSON.stringify({
        route: "payment-orders",
        stage: "approved_amount_mismatch",
        order_id: current.id,
        expected_cents: current.amountInCents,
        received_cents: snapshot.amountInCents,
        received_currency: snapshot.currency,
      }));
      throw new PaymentOrderMismatchError();
    }

    if (!canApplyPaymentStatus(current.status, snapshot.status)) return current;

    const now = new Date().toISOString();
    const update = supabase
      .from("payment_orders")
      .update({
        provider_order_id: snapshot.providerOrderId,
        status: snapshot.status,
        provider_status: snapshot.providerStatus,
        status_detail: snapshot.providerStatusDetail,
        approved_at: current.approvedAt ?? (snapshot.status === "approved" ? now : null),
        updated_at: now,
      })
      .eq("id", current.id)
      .eq("status", current.status);
    const guardedUpdate = current.providerOrderId === null
      ? update.is("provider_order_id", null)
      : update.eq("provider_order_id", current.providerOrderId);
    const { data, error } = await guardedUpdate.select(paymentOrderColumns).maybeSingle();

    if (error) throw new PaymentOrderPersistenceError();
    if (data) return mapPaymentOrder(data);

    // The webhook and the checkout poll can race. Recheck the persisted state.
    const latest = await findPaymentOrderByExternalReference(current.externalReference);
    if (latest?.id !== current.id) throw new PaymentOrderPersistenceError();
    current = latest;
  }

  throw new PaymentOrderPersistenceError();
}

function mapPaymentOrder(value: unknown): PaymentOrder {
  if (!isRecord(value)) throw new PaymentOrderPersistenceError();

  const row = value;
  if (
    typeof row.id !== "string" ||
    typeof row.user_id !== "string" ||
    !isServiceId(row.service_id) ||
    typeof row.amount_cents !== "number" ||
    row.currency !== "BRL" ||
    (typeof row.provider_order_id !== "string" && row.provider_order_id !== null) ||
    typeof row.external_reference !== "string" ||
    typeof row.checkout_session_id !== "string" ||
    typeof row.idempotency_key !== "string" ||
    (row.payment_method !== "pix" && row.payment_method !== "card") ||
    !isPaymentStatus(row.status) ||
    (typeof row.provider_status !== "string" && row.provider_status !== null) ||
    (typeof row.status_detail !== "string" && row.status_detail !== null) ||
    (typeof row.approved_at !== "string" && row.approved_at !== null)
  ) {
    throw new PaymentOrderPersistenceError();
  }

  return {
    id: row.id,
    userId: row.user_id,
    serviceId: row.service_id,
    amountInCents: Number(row.amount_cents),
    currency: row.currency,
    providerOrderId: row.provider_order_id,
    externalReference: row.external_reference,
    checkoutSessionId: row.checkout_session_id,
    idempotencyKey: row.idempotency_key,
    paymentMethod: row.payment_method,
    status: row.status,
    providerStatus: row.provider_status,
    statusDetail: row.status_detail,
    approvedAt: row.approved_at,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    value === "pending" ||
    value === "approved" ||
    value === "rejected" ||
    value === "cancelled" ||
    value === "refunded"
  );
}

export class PaymentOrderPersistenceError extends Error {
  constructor() {
    super("Payment order persistence failed.");
    this.name = "PaymentOrderPersistenceError";
  }
}

export class PaymentOrderMismatchError extends Error {
  constructor() {
    super("Provider order does not match the local payment order.");
    this.name = "PaymentOrderMismatchError";
  }
}
